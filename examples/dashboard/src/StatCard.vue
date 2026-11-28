<script setup lang="ts">
defineProps<{ label: string, value: string, delta: string, up?: boolean }>()
</script>

<template>
  <article class="stat">
    <p class="label">{{ label }}</p>
    <p class="value">{{ value }}</p>
    <p class="delta" :class="{ up }">{{ delta }}</p>
  </article>
</template>

<style scoped>
.stat { display: flex; flex-direction: column; gap: 8px; padding: 24px; border-radius: 20px; background: #161618; border: 1px solid #232326; }
.label { margin: 0; color: #8a8a8f; font-size: 14px; }
.value { margin: 0; font-size: 36px; font-weight: 700; letter-spacing: -0.03em; }
.delta { margin: 0; color: #ff6b5e; font-size: 13px; }
.delta.up { color: #5fd38d; }
</style>
