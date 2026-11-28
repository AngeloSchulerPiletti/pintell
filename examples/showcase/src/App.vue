<script setup lang="ts">
import FeatureCard from './FeatureCard.vue'
</script>

<template>
  <div class="page">
    <header class="nav">
      <strong class="logo">Field Notes</strong>
      <nav>
        <a>Journal</a>
        <a>Index</a>
        <a>About</a>
      </nav>
    </header>
    <main>
      <section class="hero">
        <p class="eyebrow">Issue 12 · Autumn</p>
        <h1>Notes on making things quieter.</h1>
        <p class="lead">A small journal about type, grids and the space between them. Published four times a year, read in one sitting.</p>
        <div class="actions">
          <button class="primary" type="button">Read the issue</button>
          <button class="secondary" type="button">Subscribe</button>
        </div>
      </section>
      <section class="grid">
        <FeatureCard index="01" title="Grids that breathe" text="Why eight is enough, and when to break it on purpose." />
        <FeatureCard index="02" title="One accent color" text="Red does the talking. Everything else stays quiet." />
        <FeatureCard index="03" title="Helvetica, again" text="A love letter to the typeface everyone pretends to be tired of." />
      </section>
    </main>
  </div>
</template>

<style>
body { margin: 0; background: #fff; color: #1a1a1a; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
.page { max-width: 1120px; margin: 0 auto; padding: 32px 48px 96px; }
.nav { display: flex; align-items: center; justify-content: space-between; }
.logo { font-size: 18px; letter-spacing: -0.02em; }
.nav nav { display: flex; gap: 32px; color: #6e6e6e; font-size: 14px; }
.hero { padding: 120px 0 88px; max-width: 760px; }
.eyebrow { margin: 0 0 24px; color: #e5372f; font-size: 14px; font-weight: 500; }
h1 { margin: 0; font-size: 72px; line-height: 1.02; letter-spacing: -0.035em; font-weight: 700; }
.lead { margin: 32px 0 0; max-width: 560px; color: #6e6e6e; font-size: 20px; line-height: 1.5; }
.actions { display: flex; gap: 16px; margin-top: 40px; }
button { height: 48px; padding: 0 24px; border: 0; border-radius: 8px; font: 500 16px 'Helvetica Neue', Helvetica, Arial, sans-serif; cursor: pointer; }
.primary { background: #1a1a1a; color: #fff; }
.secondary { background: #f5f5f5; color: #1a1a1a; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
</style>
