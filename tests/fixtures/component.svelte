<script lang="ts">
  export let open: boolean;
  const sample = '<p class="ms-in-a-script">';
</script>

{#if open}
  <button on:click={() => (open = false)} class="ms-wrong-svelte">Close</button>
{/if}
<p class={"ms-wrong-braces"} class:ms-active={open}>a</p>
<p class="ms-btn {open ? "ms-hidden" : ""}">built</p>
<p class={open ? 'ms-btn' : ''}>built</p>
