<script setup lang="ts">
defineProps<{ index: string, title: string, text: string }>()
</script>

<template>
  <article class="feature">
    <span class="index">{{ index }}</span>
    <h3>{{ title }}</h3>
    <p>{{ text }}</p>
  </article>
</template>

<style scoped>
.feature { display: flex; flex-direction: column; gap: 8px; padding: 32px; border: 1px solid #efebe4; border-radius: 24px; background: #fff; }
.index { color: #e5372f; font-size: 13px; font-weight: 700; }
h3 { margin: 8px 0 0; font-size: 20px; letter-spacing: -0.01em; }
p { margin: 0; color: #6e6e6e; line-height: 1.5; }
</style>
