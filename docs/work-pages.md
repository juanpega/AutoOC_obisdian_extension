# Páginas y worktrees: recorrido de desarrollo

## Development archive safety boundary

The owner-managed history review is read-only. The integrated Linux archive
prototype does not yet provide a verified scoped continuation and restart
recovery protocol: `apply-page-archive` and `recover-page-archive` refuse before
effects with `PAGE_HISTORY_ARCHIVE_UNAVAILABLE`. This is not a supported way to
unblock Page creation. The review's `applyAvailable:false` remains accurate.

Retained `page-history-archive-*` evidence beside the runtime closes ordinary
mutation admission even without `runtime/page-history-rotation`. Empty,
malformed, linked and committed-looking archives are not a history-cleared flag.
Keep originals, unknown outcomes and old receipts intact; never delete internal
archives, markers or leases to resume work. Read-only catalog/receipt inspection
remains possible. Candidate packaging and native acceptance remain outstanding.

For an interrupted prototype transaction, the development CLI exposes
`inspect-page-archive --vault ROOT --request-id ORIGINAL_ID`. It reads bounded
archive bytes/provenance even when startup is blocked, without acquiring ownership,
migrating settings or replaying effects. Prepared/retiring/retired and a recorded
continuation are observations, not verified Git or registration success.
`reservation-observed` specifically identifies an exact native queued receipt
under the retained marker after recorded retirement. It is not executable work,
ownership transfer or permission to remove either persistent admission barrier.
Incomplete/unsafe/changed evidence returns `inspection-required` (exit 2).
The command always returns `effectsVerified:false`, `authorizesCreation:false`
and `recoveryAvailable:false`; a matching archive hash never opens admission.
It is not a locked snapshot or full installation inventory. Preserve the archive,
original receipt and lease; apply/recovery remain unavailable.

Funcionalidad del candidato 1.7.22. Una página conserva el contexto de trabajo:
carpeta, rama cuando es un worktree, objetivo, definiciones vinculadas e historial.
Las definiciones de Tasks y WorkFlows siguen siendo compartidas.
Todas aparecen automáticamente en cada página, con el mismo Dashboard de áreas que
Main workspace. No hay que importar copias ni elegir cuáles enlazar.

## Archived Windows paths on Linux (development candidate)

### New Pages beside foreign disposition history (1.7.36 candidate)

CLI `create-page` and **New page → New Git worktree** share creation-specific
admission. A new Page may be prepared only when each valid foreign disposition
maps to exactly one retained Page/run and hash-verified frozen definition, with
verifiable current repository-scoped resource claims and an anchored historical
Page identity. The new folder and branch must be independent. The original
journal and snapshot bytes remain untouched.

This is not universal portability or a history migration. An unmapped Windows
folder, unknown/Main run, ambiguous identity, changed/missing snapshot or definition,
referenced runtime binding, pending removal, branch effect or pending evaluation
continues to block creation. Other unresolved creation requests are conservatively
blocked until their dependencies/effects are classified. Declared folders and
dependencies are checked; trusted Code and external engines are not sandboxed.
Creating a Page grants no authority to resume historical work or execute a task.

Admission is repeated before registration, after asynchronous branch ownership
checks. If a new conflict appears after Git preparation, the worktree and evidence
are retained without conflicting registration or automatic replay. Inspect the
retained outcome before an explicit follow-up; do not submit a new request as retry.

Known denials report `PAGE_HISTORY_IDENTITY_UNPROVEN`,
`PAGE_HISTORY_EVIDENCE_INVALID`, `PAGE_HISTORY_DEPENDENCY` or
`PAGE_HISTORY_RESOURCE_CONFLICT` with fixed guidance, not raw historical exceptions.
Preserve history and reservations. Never delete locks/journals/snapshots, rewrite
paths, migrate foreign decisions or use `recover-page-request` as a bypass.
Operational recovery, release and existing-folder admission retain strict checks.
Windows tests, plugin/DOM mocks and ZIP integrity are not native Ubuntu/Obsidian
acceptance; candidate validation must identify the exact tested artifact hashes.

The unfinished development CLI now also offers read-only
`inspect-page-history --vault ROOT --request-id ORIGINAL_REQUEST_ID`.
It reports each bounded run's fixed check/reason separately from the original
recorded refusal, without changing that receipt. Missing identity and mapping
leave independence unproven; incomplete inventories are explicit. This reads
persisted evidence, not live-owner activity, and never authorizes creation.
Absent and inconsistent retained mappings have separate fixed reasons; neither
can be repaired by this command. Catalog/runtime write remnants or detected
catalog/receipt/history-evidence changes produce an explicitly incomplete
observation, not permission to remove evidence or retry creation. The bounded
evidence comparison also refuses unsafe files and excess inventory/bytes.
Inspection beside a loaded owner does not acquire its lease, use its mutation
mailbox or certify its activity; transient writes between observations can still
escape detection.
See the [diagnostic contract and delivery limits](../Docs/cli-page-creation.md#read-only-multi-run-diagnosis-unfinished-development-candidate).
New Page assistance, reviewed archival and the linked same-vault continuation
are not yet implemented; this inspection alone does not unblock creation.

The unfinished development build also advertises `review-page-history --vault ROOT
--request ABSOLUTE_JSON`, with `{requestId,selectedRunIds:[...]}`. Unlike persisted
inspection, this read-only history review uses the actual loaded owner's exclusive
mailbox/observation reservation, or the existing foreground owner when unloaded.
It checks absent-definition evidence closure, source refusal, settings and detected
local references/activity/resources. A `reviewed` response is an observation only:
`authorizesCreation:false` and `applyAvailable:false` remain mandatory. There is
still no supported archive/apply/continuation, GUI assistance or completed 1.7.37
delivery. Do not delete history or replay creation based on its review hash.

### Retained foreign paths

An archived Page may retain its original Windows drive-absolute directory when
the vault is copied to Linux. The candidate preserves that string, Page identity,
assignments, requirement metadata and execution history, including deleted-Page
history and consistent completed removal proof. It does not rewrite or restore
the original environment. Invalid relative paths and malformed proofs still fail
without replacing the saved catalog.

Historical paths are data, not filesystem targets or permission to execute,
launch a terminal, restore, run Git, remove or discard. Native-path, ownership and
live-environment checks remain mandatory. Pending removal never automatically
resumes on opening a vault; do not remove its proof, rewrite paths or delete
history/locks as a workaround.

Valid pending removal evidence is also readable on an archived Page, but still
blocks deletion and does not make the Page runnable. Historical admission covers
drive-absolute forms such as `C:\project\page` and `C:/project/page`, not
drive-relative `C:project` paths. The proof's directory, repository and branch
must still agree with the Page; admitting foreign path strings does not relax
those consistency checks.

An archived foreign Page whose resource ownership cannot be verified can also
block preparation of another Page or removal of a native worktree. Directory
admission and removal-scope checks reject that foreign claim before probing its
path; they do not assume it is independent or release it merely because it is
archived. Existing completed-removal exclusions remain unchanged. Keep the
worktree when its removal scope cannot be verified; do not rewrite the historical
Page or erase its reservations to make another operation proceed.

Session review also keeps a listed session as a blocker when its directory, the
selected Page directory or any removal-proof location is non-native. It does not
probe those foreign locations to establish independence, even with completed
removal evidence. A Main helper may therefore remain listed for a foreign
archived Page; the independent-worktree exception requires verifiable native
locations. Review the exact session through the supported controls and confirm
its end only when actually established. Do not erase reservations or alter
historical paths to clear the review.

Finish review does not run fallback Git status against a non-native historical
directory, including an archived folder or a worktree without removal proof.
An unavailable diff or empty file list is not evidence that the historical folder
is clean or eligible for removal. Native folder change previews remain available;
ordinary folders still cannot be removed as worktrees.

If a Page's stored directory, kind, repository, branch, archived state or removal
state changes during execution, checkpoint publication rejects the changed
context before physically resolving a replacement historical location or saving
new Page progress against it. The durable checkpoint remains preserved. Review
the exact attempt and changed Page; do not rewrite its identity or retry work
automatically to clear this rejection.

Published 1.7.33's Windows-origin **execution-journal** portability is a separate
contract and did not establish archived-Page **catalog** portability. Verify
candidate artifacts by hash, not the unchanged version number. Read-only installed
CLI `pages --vault ABS_VAULT`, catalog round trips, mocked lifecycle reopen tests
and real Ubuntu/Obsidian two-opening tests provide different evidence. Native
results must identify the OS/app versions, baseline/candidate artifacts and both
openings for archived fixtures with and without completed removal proof; a build
or a copied journal alone is not native GUI verification. Test only synthetic
vaults, never the original vault.

## Empezar una funcionalidad

1. Activa **Settings → Execution → Git worktrees (developers)**.
2. En **Dashboard → + New page**, escribe un nombre, por ejemplo `Login fix`,
   y el objetivo. El nombre visible puede diferir del nombre de rama.
3. Escoge **New Git worktree**, la carpeta del repositorio, una rama nueva como
   `feat/login-fix` y una base como `main`. La base es el commit local seleccionado:
   AutoOC no hace fetch y no copia cambios sin commit de Main workspace.
4. Revisa **Prepare worktrees in this project**. Al aceptar se añade, si falta,
   `/.autooc/worktrees/` al `.gitignore`, conservando sus reglas y sin hacer commit.
   La opción **Don't show this notice again for this project** guarda la decisión
   para ese repositorio. **Reset notices** permite volver a mostrar los avisos.
5. Abre **CLI in this page**. La sesión arranca en la carpeta del worktree.
   Instala las dependencias necesarias, configura los archivos locales y asigna
   puertos distintos a los servicios que ejecutarás en paralelo. AutoOC no copia
   `.env`, credenciales ni dependencias desde Main workspace.

También puedes vincular una carpeta o un worktree existente, incluidos los
procedentes de un repositorio bare. Una carpeta ordinaria no fija una rama Git.
**Existing folder** no crea una rama ni separa los archivos: si eliges la carpeta
de Main workspace, ambas páginas trabajan sobre esos mismos archivos.

### Independent creation (development candidate)

**+ New page**, CLI creation delegated to a loaded owner and standalone
`create-page` can create an independent folder/branch beside an unrelated archived
Page with a missing folder and uncertain execution. No recovery of that old Page
is required; its metadata, history and journal are preserved. Archiving alone
does not release occupied resources.

A reused branch, overlapping folder/physical alias or conflicting terminal claim
still blocks the affected operation. The alert identifies the owning Page or Main
workspace, resource and supported action: choose an independent folder/new branch,
link an existing independent worktree, or close and confirm the conflicting session.
Unverifiable resource identities fail safely. Do not remove reservations, alter
journals or recover an unrelated Page merely to create another one.

Creation preserves owner/lease and catalog-write safeguards. Active work can hold
preparation; queued CLI requests still require successful completion of their
explicit parents. Creating a Page does not authorize an optional launch or relax
Page management, maintenance/update or recovery checks. For the CLI request and
receipt contract, see [creating Pages](../Docs/cli-page-creation.md#resource-scoped-creation-development-candidate).

## Ejecutar y alternar páginas

For a top-level catalog task (including Code) or workflow in the selected Page,
single-click to select, then use **▶ Play** in the inspector (Enter or Space),
or double-click its Dashboard circle. Both shortcuts request a run in that Page,
not Main workspace; **Open controls** remains available. Disabled or unavailable
definitions, changed/archived Pages, and active or uncertain Page runs cannot
start through these shortcuts. Repeated gestures for the same pending launch
do not start another run. Rejections appear below the Dashboard; use
**Open controls** to inspect the reason or recovery options, rather than retrying
automatically. A launch request does not guarantee provider success.
Workflow steps, including nested workflows, delays and embedded Code, have no
quick-run shortcut; their existing controls and execution rules remain unchanged.

Selecciona una tarea o workflow en el Dashboard de la página y pulsa
**Open controls → Run task here / Run workflow here**. Las definiciones nuevas
aparecen automáticamente. El resultado, log e historial pertenecen a esa página;
**Edit shared definition** modifica la definición compartida. Seleccionar un paso
permite ejecutar el workflow completo; la ejecución aislada de pasos permanece
en Main workspace. Para reutilizar una tarea en varias páginas, deja su
`workingDirectory` sin establecer. Una ruta fija fuera de la página se rechaza;
los scripts que contienen rutas absolutas deben revisarse expresamente.
Los resultados quedan asociados a cada ejecución de página.

Para workflows con varios pasos usa tareas de fondo. Una tarea CLI interactiva
solo puede ejecutarse sola o como único paso: abrir una terminal no demuestra que
el agente haya terminado. El modo predeterminado de tareas nuevas no cambia las
tareas ya guardadas.

Una sesión CLI conserva su carpeta al cambiar de página. Al volver se muestra
su terminal integrada existente. Antes de abrir otra sesión o ejecutar un
workflow se comprueba la rama del worktree; un cambio externo de rama requiere
revisar el entorno. Las reservas impiden dos escritores sobre la misma carpeta.
El paralelismo entre páginas sigue respetando las políticas exclusivas del
workflow y los límites de concurrencia. No hay una cola de espera automática.

**Overview**, el botón **O**, permite consultar páginas e historiales. Las
programaciones y los comandos AutoOC sin `--page` siguen usando Main workspace.
La pestaña visible y la carpeta de la consola no cambian ese destino.

## Open-Page refresh (development candidate)

While a Page is open, normal refresh updates its controls and **Page executions**
from the current Page/run state without requiring you to leave and reopen it.
New runs, phase changes and ownership-dependent **Stop**, **Continue** and
**Reconcile** actions remain scoped to that Page; refresh does not change their
execution or recovery rules.

The mounted Dashboard keeps its valid selection, search, filters and collapsed
areas. **Page executions** keeps its expanded/collapsed state. Unchanged regions
are not rebuilt; focus stays on a surviving action or moves to an enabled Page
control or the history summary if the focused action disappears.

After **Restore page** validates the native folder and saves successfully, the
open Page's archived label and controls update in place. Stored directory and
repository locations must be native absolute paths before inspection. The
observed folder/kind and, for a worktree, repository/branch must match the stored
identity. Failed validation or saving does not activate the Page. If its folder,
kind, repository, branch, archived state or removal state changes during
validation, review the Page before retrying; Restore does not rewrite metadata to
force agreement. Pending or completed worktree removal
keeps execution blocked and does not offer Restore; refresh never recreates a
removed environment. This describes the development candidate, not a verified
installed or published version.

## Usar AutoOC desde una CLI externa

Ejemplo PowerShell: sustituye la ruta de bóveda y los identificadores por los de
tu instalación. Consulta primero las capacidades de esa CLI:

```powershell
$vault = "C:/Projects/MyApp"
$cli = "$vault/.obsidian/plugins/auto-oc/autooc-cli.cjs"
node $cli version
node $cli help
node $cli pages --vault $vault
node $cli run --vault $vault --workflow "WORKFLOW_ID" --page "PAGE_ID"
```

Con el plugin abierto se delega al propietario compatible. Con el plugin
descargado y sin reserva, las tareas compatibles pueden ejecutarse de forma
autónoma. No hay traspaso automático de una ejecución al cerrar Obsidian, ni
paralelismo entre varios propietarios autónomos de la misma instalación.

## Terminar el trabajo

Revisa, prueba y guarda tus cambios en Git. Integra la rama desde **Merge review** o con tus herramientas
Git cuando corresponda: **Archive page no hace merge**.

Cierra las sesiones y servicios que usan esa Page y pulsa **Archive page**. Conserva
la carpeta y permite restaurarla desde Overview. Después, la página archivada ofrece
**Remove worktree**: abre una revisión y confirmación separadas para retirar la carpeta
limpia. Conserva la rama, sus commits y el historial. Para eliminar carpeta y rama juntas,
elige **Discard work** en lugar de retirar únicamente la carpeta.
Los archivos modificados, sin seguimiento o ignorados bloquean la retirada:
guarda lo necesario y retira expresamente los archivos prescindibles antes de
volver a revisar. Archivar sigue disponible aunque haya cambios locales.

Para cerrar una página de **Existing folder**, usa **Archive page**:
solo desaparece de las pestañas habituales; la carpeta y sus archivos se conservan.
El botón de confirmación permanece visible debajo de la revisión. Si está desactivado,
el texto contiguo explica el bloqueo. Cada sesión indica página, carpeta e identidad,
con acceso directo para abrirla o solicitar su cierre. Una sesión externa o sin observación
requiere confirmar su finalización; esa confirmación no mata procesos.
El diálogo se actualiza al cambiar sesiones/actividad y al volver de herramientas externas.
Mientras está bloqueado también vuelve a comprobar periódicamente el estado de Git;
**Refresh review** sigue disponible. El mensaje final confirma el cierre; puedes restaurar la página
desde **Overview** mientras conserves su carpeta.

**Changes** es una vista previa, no una confirmación de cierre. Usa **Close preview**
para volver. Tanto allí como en **Archive page** el diff muestra adiciones en verde,
eliminaciones en rojo y rangos en azul. Incluye cambios preparados y sin preparar;
el contenido de archivos sin seguimiento no se muestra. Un diff grande se acorta
con aviso para revisar el contenido completo con tu herramienta Git.

El helper de Main puede seguir abierto al archivar, retirar o descartar una Page con
worktree independiente verificado. Bloquean las sesiones de esa Page y las carpetas
solapadas cuya independencia no se pueda comprobar. Las ejecuciones y publicaciones
pendientes conservan sus controles de inactividad; un merge que modifica Main también
comprueba sus sesiones. Page management keeps its existing checks; creation uses
the resource-scoped admission described above.

Las revisiones muestran los archivos pendientes concretos, separados entre archivos
del producto/proyecto y configuración local conocida (`.obsidian` y `.env` locales).
Es una clasificación informativa por ruta: no excluye archivos de las comprobaciones
ni autoriza guardarlos, descartarlos o ignorarlos automáticamente.
Una retirada interrumpida queda pendiente de **Check removal**, que comprueba el
resultado sin repetir el borrado. No elimines reservas ni journals manualmente.

## Delete an archived Page with resolved history

In **Overview**, choose **Delete page** on the archived card and confirm. This
removes the Page from the workspace list, not its folder or Git worktree
registration. Files, branches, commits and shared tasks/workflows stay unchanged.
The same action is available inside an archived Page. To use a remaining folder
again, create a new Page with a new identity.

Resolved, non-uncertain executions (`completed`, `failed` or `abandoned`) and
completed worktree removal evidence (`removed`) do not prevent deletion.
**Deleted page history** in Overview retains the Page identity, surviving readable
logs and completed removal evidence after settings reload; it does not restore
the Page or offer execution controls. Main workspace cannot be deleted. Deleting
the card does not purge execution history; older resolved runs can separately
become disposable under the installation's history policy below.

To reclaim disk space as well as remove the card, use the separate reviewed
sequence: **Archive page → Remove worktree → Delete page**. Worktree removal
requires an eligible clean registered Git worktree, a current review and session
confirmation. Modified, untracked or ignored files block removal; they are not
automatically discarded. Main, protected/overlapping folders and ineligible
worktrees remain protected. The branch, commits and logs are retained.

For an **Existing folder** Page, archive and delete only detach its card;
the folder and its contents remain untouched. **Discard work** is a different,
destructive action for independent worktrees: it deletes their files and local
branch after its own explicit loss confirmation. It is not required to delete a
card or safely remove a clean worktree folder.

Unfinished or uncertain executions and pending removal evidence still block
deletion, as do the existing owner, activity and session guards. If removal is
interrupted or its final save fails, use **Check removal** and the existing
explicit review/recovery path. Checking inspects the outcome without replaying
deletion. Do not force removal or erase reservations/journals to bypass a blocker.
If saving card deletion fails, do not assume success: reopen Overview and inspect
the retained Page before trying again.

Dialogs keep the Page name and full folder path above the scrolling review,
with confirmation buttons visible in the footer.

## Project execution-history policy

**Settings → AutoOC → Logs → Keep resolved execution history** applies to the
host installation and all its Pages, not the focused tab or Page folder. New
projects default off; existing catalogs lacking the field keep retention on.
Invalid/unreadable configuration or missing-primary recovery evidence does not
reset that choice. Toggling only affects future runs and never purges old evidence.

Each run captures the policy at admission. With retention off, newer runs allow
eligible older opted-out journals and their verified frozen definitions/display
rows to be removed together. **Delete previous history…** independently reviews
older resolved runs even with retention on. Both paths preserve latest/current
output, required bindings/references, pending/uncertain runs, abandonment and
disposition snapshots, and Page-removal recovery dependencies. Unverifiable
legacy/foreign evidence is protected, not guessed disposable. Definitions shared
by catalog tasks/workflows and retained Page runs are never removed.

This policy also covers archived/deleted Pages; their identity and completed
worktree-removal evidence survive. Page archive/remove/delete statements about
keeping history describe those operations, not a guarantee that a later explicit
history deletion or opted-out retention will keep every resolved run forever.
Projected `.opencode/logs` files have separate controls.

Opening/reopening a vault is not conditional on purging, on Ubuntu or elsewhere.
It does not authorize starting new work over an uncertain owner or unreconciled
effect. Check actual native Ubuntu/Obsidian opening separately from synthetic
startup, Page-log/finish fixtures and package-integrity verification.

## Descartar una funcionalidad

En una página de worktree, pulsa **Discard work**. Es distinto de archivar: elimina la carpeta del
worktree, todos sus archivos —también los ignorados y sin seguimiento— y su rama
local. El historial de la página se conserva; AutoOC no permite restaurar esos archivos.

1. Revisa la carpeta, el diff y los commits. Guarda fuera del worktree lo que quieras conservar.
2. Cierra la CLI, servicios y cualquier proceso Git que lo utilice.
3. Escribe el nombre exacto de la rama y marca la confirmación de pérdida de datos.
4. Pulsa **Discard worktree and branch** y espera el mensaje de resultado.

La función no está disponible para una página de carpeta compartida ni Main.
Bloquea ramas principales o usadas por otro worktree y entornos cuya revisión
no sea fiable, incluidos enlaces, repositorios anidados, submódulos y carpetas
demasiado grandes (más de 20 000 entradas o 512 MB). No elimina ramas remotas.

Si se interrumpe, usa **Check discard**. No repite ningún borrado. Si la carpeta
ya se eliminó pero queda la rama, **Discard work** ofrece **Discard remaining branch**
tras una nueva revisión y confirmación. No borres reservas o marcadores para desbloquearlo.


## Merge review (candidato 1.7.28)

En una página de worktree disponible, **Merge review** permite elegir como destino otra rama local ya abierta en un worktree del mismo repositorio. Muestra rama, commit y carpeta de ambos lados. AutoOC ejecuta Git desde los botones; no hay que copiar órdenes a una terminal.

1. **Start merge** aplica el commit de origen en la carpeta de destino y se detiene antes del commit, incluso si sería fast-forward. Requiere ambos árboles limpios y sin actividad conocida. No hace autostash ni sobrescribe archivos ignorados.
2. Si hay conflictos, muestra los archivos reales sin declarar éxito. **Open target in VS Code** abre el destino; **Copy target path** permite utilizar otro editor. Resuelve, revisa y prepara los archivos en ese editor y ejecuta tus pruebas. Current es el destino; Incoming, el origen. AutoOC no elige resoluciones ni prepara archivos automáticamente.
3. **Recheck conflicts** inspecciona de nuevo Git. **Complete merge** crea el commit con el mensaje de merge predeterminado cuando no quedan conflictos ni ediciones rastreadas sin preparar. Conserva los hooks y la configuración de firma de Git; un error se muestra y no provoca un reintento automático.
4. **Abort merge** cancela el merge después de marcar la aceptación de pérdida de las ediciones de resolución. La confirmación se reinicia al volver a revisar. Cerrar el diálogo no aborta Git.
5. **Already integrated / Integration verified** comprueba primero que el commit de origen es ancestro del destino, aunque haya sesiones o archivos locales pendientes. No hace falta repetir el merge ni commitear configuración del plugin para acreditarlo. **Review archiving** lleva a la revisión independiente de archivo; **Remove worktree** se ofrece después de archivar y conserva rama e historial. Squash/rebase no se acreditan automáticamente; la ascendencia no certifica las pruebas.

Cada operación vuelve a comprobar la revisión, las ramas, los commits, el contenido del índice y los cambios rastreados durante un merge. Si han cambiado, exige revisar otra vez. Las acciones de la interfaz quedan desactivadas mientras Git trabaja; el propietario mantiene su reserva e impide nuevos trabajos AutoOC hasta obtener el resultado. El diálogo se actualiza con la salida de Git. Ante un fallo o interrupción, revisa el estado existente antes de otra acción; no borres locks ni repitas órdenes por inferencia.

Mantén pausadas las programaciones y detenidos los escritores externos, tareas, CLI y servicios de ambas carpetas hasta completar o abortar. La reserva de AutoOC no excluye procesos Git externos. Entre operaciones se libera la preparación de página para permitir revisar y probar; la siguiente acción revalida la actividad.

La previsualización usa `git merge-tree --write-tree`: puede crear objetos sin referencia, pero no modifica ramas, índice ni archivos. Con drivers personalizados o `merge.renormalize`, o sin un Git compatible, indica **Preview unavailable**; permite inspeccionar después un merge iniciado con otra herramienta. Muestra hasta 150 archivos y 12 000 caracteres de detalles. No cambia el esquema del catálogo ni el JSON de tareas/workflows.

## Import y CLI desde Overview

Import está disponible también en Overview: abre la importación habitual al catálogo compartido de tareas/workflows, con sus validaciones y guardado existentes. No crea copias por página ni requiere seleccionar un worktree.

CLI abre Choose CLI workspace. Hay que pulsar Use workspace en Main workspace o una página activa; se muestran nombre, ruta y rama registrada cuando corresponde. Las páginas archivadas o con retirada pendiente/completada no se ofrecen. Abrir el selector o cancelar no inicia procesos ni guarda preferencias. Si la página o carpeta cambió mientras el selector estaba abierto, se pide cerrarlo y elegir de nuevo.

La elección abre el lanzador CLI existente o recupera su terminal viva. Se conservan identidad de página, carpeta y reservas; Overview permanece como vista seleccionada. Main conserva su lanzador y su selección de carpeta habituales. Las comprobaciones del motor/propietario se siguen haciendo al lanzar la sesión. No cambia el esquema JSON ni los workflows programados.

## Tareas CLI interactivas dentro de una página (candidato 1.7.28)

Para abrir un agente sin una tarea guardada, utiliza **CLI in this page**: la carpeta del worktree se conserva aunque cambies de pestaña. Para ejecutar una tarea guardada, abre sus controles y usa **Run task here**. Si la seleccionaste dentro de un workflow, **Run this task only** ejecuta únicamente esa tarea interactiva como ejecución independiente de la página, con su carpeta y objetivo; no ejecuta los pasos anteriores ni posteriores. Los historiales de ambas ejecuciones se muestran separados.

Los workflows de varios pasos con una CLI interactiva siguen bloqueados: abrir una terminal no demuestra que el agente haya terminado. Una tarea con carpeta fija fuera de la página, cambios de rama configurados, una sesión pendiente o un ejecutable no disponible también puede rechazarse. Deja la carpeta de la tarea sin configurar si debe heredar la página; esto se decide en su definición compartida, no se cambia automáticamente. Los errores de lanzamiento quedan visibles en el diálogo para poder consultarlos. El botón de CLI manual no transmite el prompt de una tarea: para recibirlo, utiliza la tarea guardada.
