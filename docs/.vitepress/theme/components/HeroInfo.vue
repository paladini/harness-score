<script setup lang="ts">
import { useData } from 'vitepress';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

/**
 * Home hero title with a rotating word ("repository" ↔ "team"). The words
 * come from the page frontmatter (hero.headline), so every locale sets its
 * own. Without JavaScript, or with reduced motion, the first word is shown or
 * swapped without the scramble.
 */
interface Headline {
  before: string;
  words: string[];
  after: string;
}

const { frontmatter } = useData();
const hero = computed(() => frontmatter.value.hero ?? {});
const headline = computed<Headline | null>(() => hero.value.headline ?? null);

const SCRAMBLE = 'abcdefghijklmnopqrstuvwxyz';
const index = ref(0);
const shown = ref('');
let rotateTimer: ReturnType<typeof setInterval> | undefined;
let frameTimer: ReturnType<typeof setInterval> | undefined;

const words = computed(() => headline.value?.words ?? []);
const current = computed(() => words.value[index.value] ?? '');

function settle() {
  shown.value = current.value;
}

function scrambleTo(target: string) {
  if (frameTimer) clearInterval(frameTimer);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    shown.value = target;
    return;
  }
  const chars = [...target];
  const steps = 14;
  let step = 0;
  frameTimer = setInterval(() => {
    step += 1;
    const fixed = Math.floor((step / steps) * chars.length);
    shown.value = chars
      .map((ch, i) => {
        if (i < fixed || ch === ' ') return ch;
        return SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];
      })
      .join('');
    if (step >= steps) {
      clearInterval(frameTimer);
      shown.value = target;
    }
  }, 38);
}

onMounted(() => {
  settle();
  if (words.value.length < 2) return;
  rotateTimer = setInterval(() => {
    index.value = (index.value + 1) % words.value.length;
    scrambleTo(current.value);
  }, 2800);
});

onBeforeUnmount(() => {
  if (rotateTimer) clearInterval(rotateTimer);
  if (frameTimer) clearInterval(frameTimer);
});

watch(words, () => {
  index.value = 0;
  settle();
});
</script>

<template>
  <h1 class="hs-hero-heading">
    <span v-if="hero.name" class="hs-hero-name">{{ hero.name }}</span>
    <span v-if="headline" class="hs-hero-text">
      {{ headline.before
      }}<span class="hs-rotator" :class="`is-word-${index}`" aria-hidden="true"
        ><span class="hs-rotator__word">{{ shown || words[0] }}</span></span
      ><span class="hs-sr-only">{{ words.join(' / ') }}</span>{{ headline.after }}
    </span>
    <span v-else-if="hero.text" class="hs-hero-text" v-html="hero.text"></span>
  </h1>
  <p v-if="hero.tagline" class="hs-hero-tagline" v-html="hero.tagline"></p>
</template>
