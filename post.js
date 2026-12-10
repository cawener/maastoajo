// post.js — WebGL-jälkikäsittely.
//
// Maailma piirretään 2D-kankaalle (#game), joka ladataan joka ruudulla WebGL-tekstuuriksi.
// Näytönohjain tekee sen päälle:
//  - bloom: kirkkaat kohdat (ajovalot, aurinko, kipinät) hehkuvat (kirkasalue -> sumennus)
//  - värimäärittely vuorokaudenajan mukaan (ilta lämpimämpi, yö sinisempi), kontrasti, kylläisyys
//  - vinjetti reunoille
// Käyttöliittymä piirretään omalle kankaalleen päälle, jottei se hehku.
// Jos WebGL ei ole käytettävissä (tai osoitteessa on ?nogl), peli toimii kuten ennenkin.

'use strict';

const POST_VS = `
attribute vec2 p;
varying vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const POST_BRIGHT = `
precision mediump float;
varying vec2 uv;
uniform sampler2D src;
uniform float threshold;
uniform vec2 texel;
void main() {
  // 4 näytettä (alinäytteistys samalla), pehmeä kynnys
  vec3 c = texture2D(src, uv + texel * vec2(-0.5, -0.5)).rgb + texture2D(src, uv + texel * vec2(0.5, -0.5)).rgb
         + texture2D(src, uv + texel * vec2(-0.5, 0.5)).rgb + texture2D(src, uv + texel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(threshold, threshold + 0.25, l);
  gl_FragColor = vec4(c * k, 1.0);
}`;

const POST_BLUR = `
precision mediump float;
varying vec2 uv;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec3 c = texture2D(src, uv).rgb * 0.227;
  c += texture2D(src, uv + dir * 1.385).rgb * 0.316;
  c += texture2D(src, uv - dir * 1.385).rgb * 0.316;
  c += texture2D(src, uv + dir * 3.231).rgb * 0.070;
  c += texture2D(src, uv - dir * 3.231).rgb * 0.070;
  gl_FragColor = vec4(c, 1.0);
}`;

const POST_COMPOSITE = `
precision mediump float;
varying vec2 uv;
uniform sampler2D scene;
uniform sampler2D bloom;
uniform float bloomK;
uniform vec3 tint;
uniform float tintK;
uniform float sat;
uniform float contrast;
uniform float vignette;
uniform vec2 aspect;
void main() {
  vec3 c = texture2D(scene, uv).rgb;
  vec3 b = texture2D(bloom, uv).rgb;
  c += b * bloomK;
  // Värimäärittely
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, sat);
  c = (c - 0.5) * contrast + 0.5;
  c *= mix(vec3(1.0), tint, tintK);
  // Vinjetti
  vec2 d = (uv - 0.5) * aspect;
  float v = 1.0 - vignette * smoothstep(0.35, 0.95, length(d));
  gl_FragColor = vec4(clamp(c * v, 0.0, 1.0), 1.0);
}`;

class PostFX {
  static create(src) {
    if (/[?&]nogl\b/.test(location.search)) return null;
    try {
      const fx = new PostFX(src);
      return fx.ok ? fx : null;
    } catch (e) {
      console.warn('WebGL ei käytössä:', e);
      return null;
    }
  }

  constructor(src) {
    this.src = src;
    const c = (this.canvas = document.createElement('canvas'));
    c.id = 'glview';
    const gl = (this.gl = c.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false }));
    if (!gl) return;
    this.progBright = this.program(POST_BRIGHT);
    this.progBlur = this.program(POST_BLUR);
    this.progComp = this.program(POST_COMPOSITE);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.sceneTex = this.texture();
    this.w = 0;
    this.h = 0;
    this.ok = true;
  }

  program(fs) {
    const gl = this.gl;
    const sh = (type, srcText) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, srcText);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, POST_VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  texture() {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  target(w, h) {
    const gl = this.gl;
    const tex = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, w, h };
  }

  resize(w, h, cssW, cssH) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    // Bloom neljäsosaresoluutiolla: halpa ja valmiiksi pehmeä
    const bw = Math.max(1, Math.round(w / 4));
    const bh = Math.max(1, Math.round(h / 4));
    this.a = this.target(bw, bh);
    this.b = this.target(bw, bh);
  }

  pass(prog, fb, w, h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.p);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  draw() {
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
  }

  // o = { bloom, threshold, tint:[r,g,b], tintK, sat, contrast, vignette }
  render(o) {
    const gl = this.gl;
    if (!this.a) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.src);

    // 1) kirkkaat kohdat neljäsosaresoluutioon
    this.pass(this.progBright, this.a.fb, this.a.w, this.a.h);
    gl.uniform1i(this.progBright.u.src, 0);
    gl.uniform1f(this.progBright.u.threshold, o.threshold);
    gl.uniform2f(this.progBright.u.texel, 1 / this.w, 1 / this.h);
    this.draw();
    // 2) sumennus vaaka + pysty, kahdesti
    for (let i = 0; i < 2; i++) {
      this.pass(this.progBlur, this.b.fb, this.b.w, this.b.h);
      gl.bindTexture(gl.TEXTURE_2D, this.a.tex);
      gl.uniform1i(this.progBlur.u.src, 0);
      gl.uniform2f(this.progBlur.u.dir, (1 + i) / this.a.w, 0);
      this.draw();
      this.pass(this.progBlur, this.a.fb, this.a.w, this.a.h);
      gl.bindTexture(gl.TEXTURE_2D, this.b.tex);
      gl.uniform2f(this.progBlur.u.dir, 0, (1 + i) / this.a.h);
      this.draw();
    }
    // 3) kooste ruudulle
    this.pass(this.progComp, null, this.w, this.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.a.tex);
    const u = this.progComp.u;
    gl.uniform1i(u.scene, 0);
    gl.uniform1i(u.bloom, 1);
    gl.uniform1f(u.bloomK, o.bloom);
    gl.uniform3f(u.tint, o.tint[0], o.tint[1], o.tint[2]);
    gl.uniform1f(u.tintK, o.tintK);
    gl.uniform1f(u.sat, o.sat);
    gl.uniform1f(u.contrast, o.contrast);
    gl.uniform1f(u.vignette, o.vignette);
    const ar = this.w / this.h;
    gl.uniform2f(u.aspect, ar > 1 ? ar : 1, ar > 1 ? 1 : 1 / ar);
    this.draw();
    gl.activeTexture(gl.TEXTURE0);
  }
}
