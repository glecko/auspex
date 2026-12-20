# World of Darkness rules

This module contains my house rules for World of Darkness. [`src/`](./src) contains the TypeScript mechanics and YAML reader. [`data/`](./data) contains the editable YAML catalogs and [house-rules document](./data/house-rules.md).

Supply a synchronous `readText(file)` function that returns text for a path relative to `data/`, and the paths of the files in `summons`, images included, such as `summons/cadaver-alzado.yaml`. Then initialize the rules:

```ts
import { readRules, ruleFieldsFromYaml } from './src/readRules'
import { setRules } from './src/rules'

setRules(readRules(ruleFieldsFromYaml(readText), summonFiles))
```

The host provides file access and any watching or Markdown rendering. To reload, create a new `ruleFieldsFromYaml` reader and install the new result. With TypeScript installed, `tsc -p tsconfig.json` checks the module on its own.

## Credits and Intellectual Property

This application is an unofficial, non-commercial fan-made companion for *Vampiro: Edad Oscura – Edición Vigésimo Aniversario* (2016).

Original Spanish edition published by Nosolorol Ediciones. Original game developed and published under the White Wolf Publishing name.

Vampire, World of Darkness, White Wolf and associated intellectual properties are owned by Paradox Interactive AB and/or its affiliated rights holders.

All copyrighted game text, characters, settings, artwork and other original materials remain the property of their respective rights holders.

This project is independently developed, open-source, and is not affiliated with, endorsed by, or sponsored by Paradox Interactive, White Wolf or Nosolorol Ediciones.
