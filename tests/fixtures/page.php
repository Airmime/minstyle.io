<?php /* template */ ?>
<button class="ms-btn ms-<?= $size ?>">built</button>
<button class="ms-btn <?php if ($a): ?> ms-primary <?php else: ?> ms-danger <?php endif ?>">one or the other</button>
<button <?php if ($a->b): ?>disabled<?php endif ?> class="ms-wrong-condition">a</button>
<p class="<?= $on ? "ms-wrong-quotes" : "" ?>">b</p>
<p class="<?php if ($a): ?>ms-wrong-php<?php endif ?>">c</p>
