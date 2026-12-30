# Gestión de Pages por CLI (candidato 1.7.29)

El agente puede revisar una Page y enviar una decisión explícita al propietario
AutoOC abierto. Consultar `version` y `help` de la instalación seleccionada:
CLI y propietario deben anunciar `pageManagement:1`. No hay fallback autónomo
para estas operaciones; crear Pages y ejecutar workflows conservan sus contratos
anteriores.

## Consultar y actuar

`review-page --vault ROOT --page ID --kind merge|finish|discard|delete` devuelve
JSON con la Page, revisión, sesiones observadas, `reviewHash` y `requestId`.
Solo merge admite `--target ABS_DIRECTORY`. El destino es una carpeta revisada,
no un nombre de rama supuesto. En finish se distinguen los bloqueos de archivo
y de retirada. Las revisiones no escriben el catálogo ni hacen merge; la
previsualización Git puede crear objetos sin referencia con merge-tree.

`page-action --vault ROOT --request ABS_JSON` recibe `pageId`, `action` y el
`reviewHash` superior devuelto por una revisión vigente. La decisión solo admite
los campos de su acción:

| Acción | Revisión | Datos adicionales |
| --- | --- | --- |
| `merge-start` | merge | `targetDirectory` |
| `merge-complete` | merge | `targetDirectory` |
| `merge-abort` | merge | `targetDirectory`, `confirmLoss:true` |
| `archive` | finish | Ninguno |
| `remove-worktree` | finish | `sessionsClosed:true` |
| `discard` | discard | `branchName`, `sessionsClosed:true`, `confirmLoss:true` |
| `delete` | delete | `confirmDelete:true`; exceptional-only additionally requires `force:true` and a non-blank `reason` |

Each action uses the same plugin operations as the UI. A stale review hash is
rejected before applying the action. Git operations recheck their relevant Git
state and target under the owner's reservation. Catalog deletion instead
rechecks Page identity, execution evidence, inactivity, sessions and reservations;
it does not require the retired worktree to exist or run Git to remove it again.
No fields are added to task/workflow JSON. Terminals are not automatically closed
and the requester's session is not exempt. Reviews may run during execution;
mutations retain exclusivity, activity and session guards.

La propia terminal de un agente puede impedir el merge o la retirada de su
carpeta. Debe entregar ese diagnóstico o continuar desde un contexto autorizado
libre, sin detener su padre ni confirmar falsamente procesos cerrados. Main
puede seguir abierto al cerrar una Page independiente; merge comprueba también
su destino. La integración no certifica las pruebas del producto.

## Continuidad y límites

El buzón publica aceptación durable antes del efecto y no reproduce una petición
ya recibida. La CLI emite el `requestId` en stderr al enviar y lo conserva en la
respuesta o error. Ante incertidumbre, usar `inspect-request` o `follow` con ese
mismo UUID. `--include-output true` devuelve `pageManagement` con el resultado;
sin esa opción se limita a identidad, hash y estado aplicado.

`applied:true` significa que terminó esa acción, no que terminó todo el cierre.
La revisión posterior es otra consulta. Un fallo conserva su recibo como
incierto: puede haber efectos parciales. Interrumpir la espera no garantiza
cancelar una acción aceptada. No reenviar ni crear una solicitud nueva por un
timeout, ni borrar reservas o marcas de retirada.

Las respuestas se limitan al tamaño admitido por el transporte. Listas y
detalles acortados anuncian `truncated:true` y recuentos completos; el hash y las
validaciones siguen utilizando la evidencia completa. Las retiradas
interrumpidas mantienen sus flujos de recuperación de interfaz.

## Refresco del diálogo

Merge review conserva el contenido y mantiene los botones utilizables durante
consultas automáticas. Un cambio real actualiza los controles según el nuevo
estado; una acción explícita bloquea mientras modifica Git. Cada consulta lleva
una generación local: una respuesta anterior a un cambio de destino, reconsulta
manual, acción o cierre no puede sustituir el resultado ni desbloquear botones.
Un fallo de consulta deshabilita las acciones antiguas y ofrece reintento.

Guía de operación distribuida: `skills/autooc-runtime/SKILL.md`. Las capacidades
y hashes del paquete concreto prevalecen sobre compartir el número 1.7.29.


## Delete review and the historical-uncertainty exception (development candidate)

Verify the selected package's help, not just its version number. Delete review
returns `review.mode`: `normal`, `exceptional-only`, or `prohibited`, plus
structured `reasons` (`code`, optional `runId`/`phase`), `affectedCount` and
`affectedAttempts` (`runId`, `phase`, `reason`). It never includes task prompts or
outputs. Lists can be shortened with `truncated:true`; the count and hash still
cover the complete evidence.

Normal deletion of archived Pages with resolved, non-uncertain completed, failed
or abandoned history needs only `confirmDelete:true`, without a reason or force.
Only terminal historical uncertainty may be accepted exceptionally. A worktree
Page must additionally have consistent, completed retirement evidence. Main,
non-archived Pages, live/unfinished work, pending/unobserved sessions, retained
execution reservations, pending writes/removal and unverifiable or inconsistent
evidence remain prohibited. `force` neither proves inactivity nor resolves a run.
Archive, recovery, removal and discard rules are unchanged.

Both interfaces use the same reviewed command. Exceptional confirmation retains
`pageId`, `action:"delete"`, `reviewHash` and `confirmDelete:true`, adding
`force:true` and a non-whitespace, single-line `reason` of at most 1000 characters.
There is no `--force` flag or second deletion route. Revalidation under the
owner's reservation binds the Page, exact attempt set, full journals and relevant
catalog/activity/session/reservation evidence before presentation truncation.
A change requires a fresh review, not reuse of an old hash.

Deletion removes only the active catalog entry. Original phases, uncertainty,
journals/logs, completed retirement/closure evidence and other Pages remain
unchanged. The retained entry atomically records `deletedAt` and
`exceptionalDeletion` with reason, trusted Obsidian owner token/PID and all
affected run IDs. Legacy entries without this audit remain readable.

## Exercised synthetic two-step example

`tests/finish-work.test.cjs` contains **synthetic CLI example reviews,
exceptionally deletes and inspects retained uncertain history and receipt**.
It creates an isolated temporary vault and retired worktree Page named `page`,
with one abandoned uncertain run; it uses the built CLI and actual plugin code
inside an Obsidian VM double. Run from the repository root:

```text
node --test --test-name-pattern="synthetic CLI example" tests/finish-work.test.cjs
```

The exercised command sequence is below. `CLI`, `ROOT`, `ACTION_JSON`, the hash
and IDs are values returned by that isolated fixture, not real Pages to clean.
The test writes valid JSON using the returned 64-character hash.

```text
node CLI review-page --vault ROOT --page page --kind delete
```

Observed: `mode:"exceptional-only"`, `affectedCount:1`, original run ID and
`phase:"abandoned"`. Ordinary delete with the same hash is rejected. The second
step writes this action (replace the placeholder with the review's top-level hash):

```json
{
  "pageId": "page",
  "action": "delete",
  "reviewHash": "<returned reviewHash>",
  "confirmDelete": true,
  "force": true,
  "reason": "Synthetic retained-history example"
}
```

```text
node CLI page-action --vault ROOT --request ACTION_JSON
node CLI inspect-request --vault ROOT --request-id REQUEST_ID --include-output true
node CLI pages --vault ROOT
node CLI inspect-request --vault ROOT --run RUN_ID --include-output true
```

Observed: one applied deletion, a finished receipt and absence from `pages`.
Run inspection correctly remains `unknown`/`abandoned` (exit 2), not successful;
uncertain output is not presented as an observed result. After settings reload,
**Overview → Deleted page history → the Page → Logs** uses the retained history
provider to read the unchanged original journal. The fixture verifies that
provider; DOM tests verify the read-only history controls. These are automated
synthetic checks, not native Obsidian GUI observations.

On timeout, inspect/follow the **original mutation requestId** before any further
action. Do not blindly replay a deletion, rewrite outcomes, erase logs, remove
branches/folders, or use AUT2-005, AUT2-006 or the paused Page as test data.
