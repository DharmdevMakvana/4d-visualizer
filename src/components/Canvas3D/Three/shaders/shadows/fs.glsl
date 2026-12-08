uniform sampler2D uTexture;

varying vec2 vUv;

void main() {

  float texture = texture2D(uTexture, vUv).r;
  


  float shadowAlpha = 1.0 - smoothstep(0.02, 0.15, texture);
  vec4 shadows = vec4(0.0, 0.0, 0.0, shadowAlpha * 0.5);


  float lightAlpha = smoothstep(0.2, 1.0, texture);
  vec4 lights = vec4(1.0, 1.0, 1.0, lightAlpha * 0.5);



  vec4 outputColor = mix(shadows, lights, texture);


  gl_FragColor = outputColor;
  // #include <tonemapping_fragment>
  // #include <colorspace_fragment>

}
