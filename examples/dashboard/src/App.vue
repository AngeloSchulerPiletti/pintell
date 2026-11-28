<script setup lang="ts">
import StatCard from './StatCard.vue'

const bars = [42, 58, 51, 66, 72, 61, 80, 77, 88, 84, 93, 101]
const months = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const signups = [
  { name: 'Lena Fischer', plan: 'Team', city: 'Zurich', when: '2 min ago' },
  { name: 'Marco Rossi', plan: 'Pro', city: 'Milan', when: '18 min ago' },
  { name: 'Aiko Tanaka', plan: 'Pro', city: 'Osaka', when: '1 h ago' },
  { name: 'Sam Carter', plan: 'Starter', city: 'Austin', when: '3 h ago' },
]
</script>

<template>
  <div class="shell">
    <aside class="side">
      <strong class="logo">Orbit</strong>
      <nav>
        <a class="on">Overview</a>
        <a>Customers</a>
        <a>Revenue</a>
        <a>Settings</a>
      </nav>
    </aside>
    <main class="main">
      <header class="top">
        <div>
          <h1>Overview</h1>
          <p class="sub">Last 12 months</p>
        </div>
        <button type="button" class="export">Export</button>
      </header>
      <section class="stats">
        <StatCard label="Revenue" value="$482k" delta="+12.4% vs last year" up />
        <StatCard label="Active users" value="18,240" delta="+3.1% this month" up />
        <StatCard label="Churn" value="2.8%" delta="+0.4 pts this month" />
      </section>
      <section class="panel">
        <header class="panel-head">
          <h2>Monthly revenue</h2>
          <span class="sub">in thousands</span>
        </header>
        <div class="chart">
          <div v-for="(bar, index) in bars" :key="index" class="bar-wrap">
            <div class="bar" :style="{ height: `${bar * 1.6}px` }" />
            <span>{{ months[index] }}</span>
          </div>
        </div>
      </section>
      <section class="panel">
        <header class="panel-head">
          <h2>Recent signups</h2>
        </header>
        <table>
          <tbody>
            <tr v-for="person in signups" :key="person.name">
              <td>{{ person.name }}</td>
              <td class="muted">{{ person.city }}</td>
              <td><span class="plan">{{ person.plan }}</span></td>
              <td class="muted right">{{ person.when }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </main>
  </div>
</template>

<style>
body { margin: 0; background: #0b0b0c; color: #f2f2f3; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
.shell { display: grid; grid-template-columns: 220px 1fr; min-height: 100vh; }
.side { display: flex; flex-direction: column; gap: 40px; padding: 32px 24px; border-right: 1px solid #1c1c1f; }
.logo { font-size: 20px; letter-spacing: -0.02em; }
.side nav { display: flex; flex-direction: column; gap: 4px; }
.side a { padding: 8px 12px; border-radius: 10px; color: #8a8a8f; font-size: 14px; }
.side a.on { background: #1a1a1d; color: #f2f2f3; }
.main { display: flex; flex-direction: column; gap: 24px; padding: 32px 40px; }
.top { display: flex; align-items: flex-end; justify-content: space-between; }
h1 { margin: 0; font-size: 32px; letter-spacing: -0.03em; }
h2 { margin: 0; font-size: 16px; }
.sub { margin: 4px 0 0; color: #8a8a8f; font-size: 13px; }
.export { height: 36px; padding: 0 16px; border: 1px solid #2a2a2e; border-radius: 10px; background: #161618; color: #f2f2f3; font: 500 14px 'Helvetica Neue', Helvetica, Arial, sans-serif; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
.panel { padding: 24px; border-radius: 20px; background: #161618; border: 1px solid #232326; }
.panel-head { display: flex; align-items: baseline; gap: 12px; margin-bottom: 20px; }
.chart { display: flex; align-items: flex-end; gap: 12px; height: 180px; }
.bar-wrap { display: flex; flex: 1; flex-direction: column; align-items: center; gap: 8px; }
.bar { width: 100%; border-radius: 8px 8px 4px 4px; background: linear-gradient(#f2f2f3, #6d6d73); }
.bar-wrap span { color: #6d6d73; font-size: 11px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
td { padding: 12px 0; border-top: 1px solid #222225; }
tr:first-child td { border-top: 0; }
.muted { color: #8a8a8f; }
.right { text-align: right; }
.plan { padding: 4px 10px; border-radius: 999px; background: #222225; font-size: 12px; }
</style>
