# World of Darkness rules

This module contains my house rules for World of Darkness. [`src/`](./src) contains the TypeScript mechanics and YAML reader. [`data/`](./data) contains the editable YAML catalogs and [house-rules document](./data/house-rules.md).

Supply a synchronous `readText(file)` function that returns text for a path relative to `data/`, then initialize the rules:

```ts
import { readRules, ruleFieldsFromYaml } from './src/readRules'
import { setRules } from './src/rules'

setRules(readRules(ruleFieldsFromYaml(readText)))
```

The host provides file access and any watching or Markdown rendering. To reload, create a new `ruleFieldsFromYaml` reader and install the new result. With TypeScript installed, `tsc -p tsconfig.json` checks the module on its own.
