---
id: arboleda-lhiannan
title: Arboleda Lhiannan
---

## Plot

Los jugadores van a dar caza a la tribu de Lhiannan, cuyo refugio principal en Lituania es una inmensa arboleda sagrada.

[Arboleda Lhiannan](image:img-arboleda-lhiannan)

[La tribu de Lhiannan](image:img-lhiannan)

## Layout

En las profundidades de un bosque, una colina cubierta de árboles enormes que tapan la luz del sol completamente. Son árboles milenarios, sobrenaturalmente altos.

## (Supervivencia check) 3 caminos

En la entrada de la arboleda hay 3 caminos que llevan a las profundidades.

Astucia + Supervivencia D8 para encontrar pistas sobre el camino correcto:

1. La parte de atrás de los árboles del camino correcto tiene unos hongos creciendo, el resto no. Algo chungo hay hacia los otros 2 caminos.
2. El cantar de los pájaros solo proviene del camino correcto.

## (Danger) Mhallacht de la Cyoeraeth

Los Lhiannan han secuestrado a un NPC ser querido de uno de los PJs, y lo han usado para usar el Poder Ogham 3. Idealmente afecta a un PJ que no sea mago, para no desactivarlo del todo.

Los PJs llegan a un claro y se encuentran al NPC atado a un dolmen, con la piel enfermiza y una niebla espesa a su alrededor. Por todo su cuerpo está inscrito el nombre del PJ. Cuando el PJ objetivo está cerca, la niebla se dispersa.

El poder se activa cuando el PJ lee su nombre en la piel del NPC. El corazón del NPC estalla de miedo, y el PJ recibe los siguientes efectos:

1. Se vuelve incapaz de pronunciar ninguna palabra. Puede gruñir o gemir.
2. Enferma y se vuelve débil. +1D a todas las tiradas físicas.
3. No puede gastar sangre (ni para Disciplinas).

Dura 24h.

## (Puzzle) Cuencos de agua

El camino está bloqueado por un entramado vegetal de árboles. Hay una fuente de la que sale agua. En un altar hay 2 cuencos, en uno pone “3” (caben 3 litros) y en el otro pone “5” (caben 5 litros). En el centro del altar hay un círculo con el número “4” en el centro.

Los cuencos son extremadamente asimétricos y tienen formas raras. Solo es posible saber si están llenos o no.

Si colocan un cuenco con 4 litros de agua en el círculo, el entramado vegetal se abrirá y les dejará pasar.

Solución: Rellenar el C5 → Rellenar el C3 (dejando 2L en C5) → Vaciar el C3 → Verter los 2L de C5 en el C3 (dejando 1L de espacio) → Rellenar el C5 → Verter en el C3 hasta que esté lleno → El C5 tiene 4 litros exactos.

## (Danger) Ratas con peste bubonica

50 ratas emergen de entre los árboles y se lanzan como locas a atacar a los PJs. Son inofensivas (no hacen daño), pero pueden infectarles con peste bubónica. Ver “Asedio de Trakai” para efectos de la peste.

#### Ataque ratas

- En grupos de 10. todos los PJs no infectados. Los diferentes grupos elegirán target equitativamente entre todos los PJs no infectados.
- Tirán 1-10 dados (1 por rata en el grupo) para impactar. Ignoran escudos (atacan a las piernas). Si impactan, tiran 1-5 dados de damage (1 por cada 2 ratas, round down), contra la Resistencia/Fortaleza del PJ.
- Si hacen damage, el PJ tiene que tirar Medicina D(6 + damage). Si falla, contrae la peste bubónica.

#### Ataque players

- Impactar a las ratas es D8, a menos que sea un ataque en área o hechizo. Si le dan, la rata (solo 1) muere automáticamente (no se tira damage).
  - A base de ataques single-target es horriblemente lento matar las ratas. Necesitaran usar ataques en área o ser creativos.

#### Formula AnyDice

```
DIFFICULTY: 7
DADOS_IMPACTAR: 10
DADOS_DAMAGE: 5
DADOS_RESISTENCIA: 5
DADOS_MEDICINA: 2
BASE_DIFFICULTY_MEDICINA: 6

NORMAL: d{-1:1, 0:(DIFFICULTY - 2), 1:(11 - DIFFICULTY)}

function: success COUNT:n {
  if COUNT >= 1 {
    result: 1
  }
  result: 0
}

function: medicine outcome DAMAGE:n {
  if DAMAGE <= 0 {
    result: 1
  }

  MEDDIFF: BASE_DIFFICULTY_MEDICINA + DAMAGE

  if MEDDIFF > 10 {
    result: 0
  }

  MEDDIE: d{-1:1, 0:(MEDDIFF - 2), 1:(11 - MEDDIFF)}

  result: [success DADOS_MEDICINA d MEDDIE]
}

function: final outcome IMPACTS:n {
  if IMPACTS <= 0 {
    result: 1
  }

  result: [medicine outcome ((IMPACTS + DADOS_DAMAGE) d NORMAL - DADOS_RESISTENCIA d NORMAL)]
}

output [final outcome DADOS_IMPACTAR d NORMAL]
```

#### Balancing

1. Assuming: Resistencia 5.
   1. Fortaleza les protege seguro, damos por sentado que siempre tienen la opción de gastar 1S por turno para salvarse.
2. P por ataque de infectar a alguien con 0 Medicina: 52%.
3. P por ataque de infectar a alguien con 2 Medicina: 33%.

#### Other

1. Las ratas no tienen sangre útil ni para 1S entre todas.
2. Si todos los PJs están infectados, las ratas se dispersan.

## (Puzzle) Orden de imágenes

El camino está bloqueado por un entramado vegetal de árboles. Los PJs encuentran 4 dibujos rupestres que tienen que ordenar. Un árbol con cara les habla, y les dice que hablen con él cuando hayan ordenado las escenas. [Hay imagen](image:img-dibujos-rupestres).

**Solución:** Amanecer → Mediodía → Atardecer → Noche

**Si se equivocan:** El jugador que ha hablado con el árbol recibe 1A de una cerbatana envenenada que se dispara de entre los árboles.

## (Boss final) Matriarca & tribu

La tribu entera les espera en el centro de la arboleda. Cada uno se ha preparado para el combate con un ritual de Ogham.

1. Matriarca (7ª generación) / Glasto de Teutates
   1. Focus Presencia: Usa “Majestad” y “Amor” sobre un PJ.
   2. Focus distancia: Dispara a los PJs con un arco.
   3. +3 a tiradas de damage.
   4. 3 dados de absorción gratis a gastar durante el combate.
   5. Ignora penalización por heridas y Rotschreck.
2. 1x Lhiannan de 8ª generación / Glasto de Teutates
   1. Focus melee: Lucha con un hacha de 2 manos.
   2. +2 a tiradas de damage.
   3. 2 dados de absorción gratis a gastar durante el combate.
   4. Ignora penalización por heridas y Rotschreck.
3. 2x Lhiannan de 9ª generación / Consagración de Esus
   1. Focus Animalismo: Invocan osos para luchar a su lado.

#### Consagración de Esus

Han repartido varias trampas de plantas enredaderas durmientes que se activan cuando se pisan. Si un PJ las pisa:

1. Debe hacer una tirada de Destreza + Atletismo D9 para evitar que le atrapen.
2. Si le atrapan, puede hacer una tirada de Destreza + Prestidigitación D8 cada turno para liberarse (gasta una acción principal).
3. Alternativamente, otro PJ puede destruir las plantas matándolas (tienen 3 de vida, no tienen Resistencia).
4. Al inicio de cada turno que está atrapado, recibe 4C porque las plantas lo estrujan.
5. No le pueden dar con ataques cuerpo a cuerpo sin destruir las plantas antes.

## (Reward) Arco & amuleto

La matriarca tiene un arco hecho de ramas encantadas que da +3 dados de damage y nunca falla. Si la tirada de impacto es 0 éxitos, puede gastar 1S para convertirlo en 1 éxito. No salva de pifias.

También hay un amuleto mágico hecho de hiedras que el portador puede consumir (una sola vez) como reacción para convertirse en un árbol y evitar todo el damage de un ataque físico. Debe usarse tras ver el damage, pero antes de tirar Resistencia.
