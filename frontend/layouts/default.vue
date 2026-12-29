<template>
  <div class="sky">
    <header class="mast"><BrandMark /><ThemeControl /></header>
    <main class="guest">
      <div class="scene" aria-hidden="true"><OrbitArt /></div>
      <section class="glass auth-card"><slot /></section>
    </main>
    <footer class="guest-foot"><span>Hyperion 11</span><span>账号中心</span></footer>
  </div>
</template>
