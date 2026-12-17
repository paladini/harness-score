<script setup lang="ts">
import { useData } from 'vitepress';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

/**
 * Home hero title with a rotating word ("repository" ↔ "team"). The words
 * come from the page frontmatter (hero.headline), so every locale sets its
 * own. The old word fades out with a small upward slide and the new one fades
 * in from below. The box around the word eases to the new word's width, so
 * the rest of the line glides instead of jumping. Without JavaScript the
 * first word is shown; with reduced motion the words swap with no animation.
 */
interface Headline {
  before: string;
  words: string[];
  after: string;
}

const { frontmatter } = useData();
const hero = computed(() => frontmatter.value.hero ?? {});
const headline = computed<Headline | null>(() => hero.value.headline ?? null);

const index = ref(0);
const width = ref<number | null>(null);
const measures = ref<HTMLElement[]>([]);
let rotateTimer: ReturnType<typeof setInterval> | undefined;

const words = computed(() => headline.value?.words ?? []);
const current = computed(() => words.value[index.value] ?? '');

function widthOf(i: number): number | null {
  const el = measures.value[i];
  return el ? el.getBoundingClientRect().width : null;
}

function fitWidth() {
  width.value = widthOf(index.value);
}

/** While the old word fades out, make room for the new one if it is wider. */
function next() {
  const from = widthOf(index.value) ?? 0;
  index.value = (index.value + 1) % words.value.length;
  const to = widthOf(index.value) ?? 0;
  width.value = Math.max(from, to);
}

onMounted(() => {
  fitWidth();
  document.fonts?.ready.then(fitWidth);
  window.addEventListener('resize', fitWidth);
  if (words.value.length < 2) return;
  rotateTimer = setInterval(next, 2800);
});

onBeforeUnmount(() => {
  if (rotateTimer) clearInterval(rotateTimer);
  window.removeEventListener('resize', fitWidth);
});

watch(words, async () => {
  index.value = 0;
  await nextTick();
  fitWidth();
});
</script>

<template>
  <h1 class="hs-hero-heading">
    <span v-if="hero.name" class="hs-hero-name">{{ hero.name }}</span>
    <span v-if="headline" class="hs-hero-text">
      {{ headline.before
      }}<span
        class="hs-rotator"
        :style="width ? { width: `${width}px` } : undefined"
        aria-hidden="true"
        ><Transition name="hs-word" mode="out-in" @before-enter="fitWidth"
          ><span
            :key="index"
            class="hs-rotator__word"
            :class="`is-word-${index}`"
            >{{ current || words[0] }}</span
          ></Transition
        ><span
          v-for="(word, i) in words"
          :key="`m-${i}`"
          ref="measures"
          class="hs-rotator__word hs-rotator__measure"
          >{{ word }}</span
        ></span
      ><span class="hs-sr-only">{{ words.join(" / ") }}</span
      >{{ headline.after }}
    </span>
    <span v-else-if="hero.text" class="hs-hero-text" v-html="hero.text"></span>
  </h1>
  <p v-if="hero.tagline" class="hs-hero-tagline" v-html="hero.tagline"></p>
</template>
