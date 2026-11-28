<script lang="ts">
    import Dataloader from "#lib/component/dataloader.svelte";
    import Octaves from "#lib/component/octaves.svelte";
    import { note } from "#lib/model/note.ts";

  
</script>

<div class="flex flex-col p-4 gap-3 bg-amber-950 rounded-sm">
  <Dataloader />

  <h1>note shower</h1>

  {#each [
    {
      chord : null
    },
    {
      chord : "G"
    },
    {
      chord : "B7"
    },
    {
      chord : "Gsus"
    },
  ] as v}
    <Octaves input={v} />
  {/each }

  <h1>Welcome to SvelteKit</h1>
  <p>Visit <a href="https://svelte.dev/docs/kit">svelte.dev/docs/kit</a> to read the documentation</p>
</div>


