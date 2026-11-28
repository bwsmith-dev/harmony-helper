<script lang="ts">
    import type { octaves } from "#lib/model/octaves-input.ts";
    import { Chord, Note } from "tonal";

  let {
    input
  } : {
    input : octaves.OctaveInput
  } = $props();
</script>

<div class="flex flex-row place-items-center">
  {#if input.chord}
    {#each Chord.notes(input.chord) as note}
      {Note.name(note)}, 
    {/each}
  {:else}
    nothing
  {/if}
</div>