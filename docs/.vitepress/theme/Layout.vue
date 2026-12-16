<script setup lang="ts">
import DefaultTheme from 'vitepress/theme';
import HeroInfo from './components/HeroInfo.vue';
import HomeLanding from './components/HomeLanding.vue';
</script>

<template>
  <DefaultTheme.Layout>
    <template #home-hero-info>
      <HeroInfo />
    </template>
    <template #home-features-after>
      <HomeLanding />
    </template>
  </DefaultTheme.Layout>
</template>
