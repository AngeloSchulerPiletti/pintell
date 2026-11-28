<script setup lang="ts">
import PlanCard from './PlanCard.vue'
</script>

<template>
  <main>
    <header>
      <h1>Pricing</h1>
      <p>Press ⌘ C F to open Pintell, or ⌥ + click anything.</p>
    </header>
    <section class="grid">
      <PlanCard name="Starter" price="$0" />
      <PlanCard name="Pro" price="$12" featured />
      <PlanCard name="Team" price="$40" />
    </section>
  </main>
</template>

<style>
body { margin: 0; font-family: system-ui, sans-serif; }
main { max-width: 960px; margin: 0 auto; padding: 48px 24px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
</style>
