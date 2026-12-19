---
id: igor
name: Igor
kind: garou
tribe: Colmillos Plateados
auspice: Galliard
rank: "3"
portrait: img-garou-igor
resolucion: 2
traits:
  Fuerza: 3
  Destreza: 4
  Resistencia: 4
  Manipulación: 5
  Astucia: 5
  Empatía: 5
  Liderazgo: 5
  Pelea: 3
  Impulso Primario: 3
  Armas C.C.: 3
  Fuerza de Voluntad: 7
  Rabia: 5
  Gnosis: 3
powers:
  - name: La Llamada de la Selva
    traits: [Resistencia, Empatía]
    difficulty: 6
    effect: Usar al inicio. Aullido. Cada éxito = 1 dado extra para impactar para los 3 Garou.
  - name: Canción de Rabia
    cost:
      gnosis: 1
    traits: [Manipulación, Liderazgo]
    difficulty: FDV
    effect: Aullido. Cada êxito = 1T de frenesi objetivo.
  - name: Sentir al Wyrm
    action: passive
    effect: Se trata como Auspex 2 a efectos de tiradas contra Obfuscación. Cuanto más malo el cainita, mas a Wyrm apesta.
hiddenCombatPowers: [Cambiar a Glabro, Cambiar a Hispo]
weapons:
  - name: Lanza
    kind: melee
    bonus: 1
    penetration: 1
forms:
  - name: Crinos
    portrait: img-igor-crinos
---

Miembro del Linaje del Lobo de Hierro
