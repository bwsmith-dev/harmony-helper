<script lang="ts">
    import Dataloader from "#lib/component/dataloader.svelte";
    import Octaves from "#lib/component/octaves.svelte";
    import { note } from "#lib/model/note.ts";

  
</script>

<div class="p-4 bg-amber-950 rounded-sm">
  <Dataloader />

  {#each [
    {
      notes : []
    },
    {
      notes : [
        {
          inner : note.NaiveNote.A,
          modifier : note.Modifier.Neutral,
          octave : 0
        },
        {
          inner : note.NaiveNote.C,
          modifier : note.Modifier.Neutral,
          octave : 0
        },
        {
          inner : note.NaiveNote.D,
          modifier : note.Modifier.Neutral,
          octave : 0
        }
      ]
    },
    {
      notes : [
        {
          inner : note.NaiveNote.C,
          modifier : note.Modifier.Neutral,
          octave : 0
        },
        {
          inner : note.NaiveNote.G,
          modifier : note.Modifier.Neutral,
          octave : 0
        },
        {
          inner : note.NaiveNote.D,
          modifier : note.Modifier.Neutral,
          octave : 0
        }
      ]
    },
    {
      notes : [
        {
          inner : note.NaiveNote.G,
          modifier : note.Modifier.Neutral,
          octave : 0
        },
      ]
    },
  ] as v}
    <Octaves input={v} />
  {/each }

  <h1>Welcome to SvelteKit</h1>
  <p>Visit <a href="https://svelte.dev/docs/kit">svelte.dev/docs/kit</a> to read the documentation</p>
</div>


