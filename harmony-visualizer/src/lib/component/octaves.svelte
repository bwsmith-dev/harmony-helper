<script lang="ts">
    import type { octaves } from "#lib/model/octaves-input.ts";
    import { Note } from "tonal";

  let {
    input
  } : {
    input : octaves.OctaveInput
  } = $props();
</script>

<div class="flex flex-row place-items-center">
  {#each input.chord as note}
    {Note.name(note)}
  {/each}
</div>