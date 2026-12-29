<script setup>
// Deterministic vector star field, no third-party background or animation.
const stars = Array.from({ length: 160 }, (_, i) => ({
  x: (i * 179.3 + Math.sin(i) * 69) % 1070,
  y: (i * 37.4 + Math.cos(i * 3) * 55) % 820,
  r: 0.65 + ((i * 41) % 17) * 0.052,
  opacity: 0.27 + ((i * 31) % 21) * 0.033
}))
</script>
<template>
  <svg viewBox="0 0 1040 820" fill="none" class="orbit-art" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="body" cx="73%" cy="12%" r="82%">
        <stop stop-color="var(--planet-cap)" />
        <stop offset=".24" stop-color="var(--planet-top)" />
        <stop offset=".68" stop-color="var(--planet-mid)" />
        <stop offset="1" stop-color="var(--planet-base)" />
      </radialGradient>
      <radialGradient id="haze">
        <stop stop-color="var(--glow)" stop-opacity=".72" />
        <stop offset="1" stop-color="var(--glow)" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="ring" x1="0" x2="1" y1=".7" y2=".3" gradientUnits="objectBoundingBox">
        <stop stop-color="var(--ring-edge)" stop-opacity=".25" />
        <stop offset=".48" stop-color="var(--ring-core)" />
        <stop offset=".78" stop-color="var(--ring-core)" stop-opacity=".95" />
        <stop offset="1" stop-color="var(--ring-edge)" stop-opacity=".46" />
      </linearGradient>
      <clipPath id="sphere"><circle cx="462" cy="427" r="199" /></clipPath>
      <clipPath id="foreground"><rect x="-448" width="900" height="135" /></clipPath>
      <path id="spark" d="M0-12 Q.8-.8 9 0 Q.8.8 0 12 Q-.8.8-9 0 Q-.8-.8 0-12Z" />
    </defs>
    <circle cx="478" cy="411" r="409" fill="url(#haze)" />
    <g fill="var(--star)">
      <circle v-for="(s, i) in stars" :key="i" :cx="s.x" :cy="s.y" :r="s.r" :opacity="s.opacity" />
      <use href="#spark" x="248" y="202" />
      <use href="#spark" x="699" y="510" />
      <use href="#spark" transform="translate(581 148) scale(.6)" />
      <use href="#spark" transform="translate(204 621) scale(.75)" />
    </g>
    <g transform="translate(462 427) rotate(-25)" stroke="var(--ring-edge)">
      <ellipse rx="490" ry="148" opacity=".33" />
      <ellipse rx="541" ry="165" opacity=".25" stroke-dasharray="3 10" />
      <ellipse rx="378" ry="92" stroke="url(#ring)" stroke-width="27" opacity=".46" />
      <ellipse rx="405" ry="103" opacity=".45" stroke-width="2" />
      <ellipse rx="325" ry="78" opacity=".56" />
    </g>
    <circle cx="462" cy="427" r="200.5" fill="var(--planet-cap)" opacity=".75" />
    <circle cx="462" cy="427" r="199" fill="url(#body)" />
    <g clip-path="url(#sphere)">
      <g transform="translate(462 427) rotate(-25)" stroke="var(--planet-band)">
        <path
          v-for="i in 70"
          :key="i"
          :d="'M-215 ' + (-252 + i * 6.6) + 'q190 ' + (126 + Math.cos(i / 8) * 44) + ' 430 0'"
          :stroke-width="1 + (i % 7)"
          :opacity="0.028 + Math.cos(i * 0.7) * 0.024"
        />
      </g>
    </g>
    <g transform="translate(462 427) rotate(-25)" clip-path="url(#foreground)" stroke="url(#ring)">
      <ellipse rx="378" ry="92" stroke-width="27" opacity=".86" />
      <ellipse rx="403" ry="101" stroke-width="2.3" />
      <ellipse rx="355" ry="79" stroke-width="4" opacity=".7" />
      <ellipse rx="332" ry="73" stroke-width="1.2" opacity=".72" />
    </g>
    <circle cx="760" cy="207" r="31" fill="url(#body)" />
    <circle cx="209" cy="524" r="13" fill="url(#body)" />
    <circle cx="783" cy="412" r="5" fill="var(--star)" />
  </svg>
</template>
