<script lang="ts">
  import Dataloader from "#lib/component/dataloader.svelte";
  import Octaves from "#lib/component/octaves.svelte";
    import { parser } from "#lib/parser/parser.ts";

  const internal_parser : parser.HarmonyParser = new parser.MockHarmonyParser();
  let intake = $state("needs replacing with sample markdown");
  let parsed = $derived(internal_parser.parse(intake));
</script>

<div class="flex flex-col p-4 gap-4 bg-primary-contrast-500 rounded-sm">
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

  <p>...yeah</p>
</div>


