<script setup lang="ts">
defineProps<{ name: string, price: string, featured?: boolean }>()
</script>

<template>
  <article class="card" :class="{ featured }">
    <h2>{{ name }}</h2>
    <p class="price">{{ price }}</p>
    <button type="button">Choose {{ name }}</button>
  </article>
</template>

<style scoped>
.card { padding: 24px; border-radius: 16px; background: #f4f4f5; display: flex; flex-direction: column; gap: 8px; }
.featured { background: #111; color: #fff; }
.price { font-size: 32px; font-weight: 700; margin: 0; }
h2 { margin: 0; }
button { height: 40px; border: 0; border-radius: 8px; background: #00dc82; font-weight: 600; cursor: pointer; }
</style>
