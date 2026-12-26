<template>
  <button class="ms-btn" :class="on ? 'ms-wrong-binding' : ''">a</button>
  <button :class="{ 'ms-active': on }" class="ms-wrong-after-binding">b</button>
  <a href="/list?class=red" class="ms-wrong-after-query">c</a>
  <p data-class="red" data-info="class='red'">d</p>
  <span class="ms-primary" :class="block">the block comes from the binding</span>
  <p CLASS="ms-wrong-uppercase">e</p>
</template>
