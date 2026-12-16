# CI, PR-flöde och auto-merge – nodia (frontend)

Allt utvecklingsarbete sker på feature-brancher. `main` ändras bara via PR:er
som har passerat alla obligatoriska kontroller. Samma upplägg finns i backendrepot
`NodiaApi`, vars `CI.md` även beskriver GitHub-appen och inställningarna i detalj.
Den här filen tar upp det som skiljer sig, främst **Lovable**.

## Flödet

Inga manuella steg behövs:

1. Pusha en branch som heter `feature/<något>` (eller låt Lovable pusha till `feature/lovable`).
2. **Auto PR** skapar en PR mot `main` (om ingen öppen PR finns) och slår på
   **auto-merge** (squash).
3. **Frontend CI** körs på PR:en vid varje push.
4. GitHub mergar automatiskt när CI är grön.
5. **Sync Lovable branch** mergar `main` tillbaka in i `feature/lovable`.

**Dependabot-PR:er:** patch- och minor-uppdateringar får auto-merge och mergas när
CI är grön. Major-uppdateringar ligger kvar för granskning. Detaljer och skydd finns
i avsnittet _Dependabot_ i `NodiaApi/CI.md`.

Direkt push, force push och radering av `main` blockeras av rulesetet
`main-protection`. Inga undantag finns – inte för admin, Lovable eller appen.

## Workflows

| Fil                         | Händelse                        | Gör                                                                       |
| --------------------------- | ------------------------------- | ------------------------------------------------------------------------- |
| `ci.yml`                    | PR mot `main`, push till `main` | `npm ci`, `npm audit` (prod, high/critical), typecheck, lint, test, build |
| `dependency-review.yml`     | PR mot `main`                   | stoppar PR:er som lägger till sårbara beroenden (high/critical)           |
| `auto-pr.yml`               | push till `feature/**`          | skapar PR om ingen finns och branchen har ändringar; slår på auto-merge   |
| `sync-lovable-branch.yml`   | push till `main`, manuellt      | mergar `main` in i `feature/lovable` (merge commit, ingen force push)     |
| `dependabot-auto-merge.yml` | PR mot `main` från Dependabot   | auto-merge för patch/minor; major lämnas för granskning                   |

## Obligatoriska kontroller

| Check                           | Workflow                |
| ------------------------------- | ----------------------- |
| `Typecheck, lint, test & build` | `ci.yml`                |
| `Dependency review`             | `dependency-review.yml` |

Beroendegranskningen (SCA) beskrivs i `NodiaApi/CI.md` under _Tredjepartsberoenden_.

PR:er granskas inte manuellt – se avsnittet om säkerhet i `NodiaApi/CI.md`. Även
Lovable-PR:er mergas automatiskt när CI är grön.

## Lovable

Lovable synkar mot **en** branch åt gången. Den branchen ska vara `feature/lovable`,
aldrig `main`.

```
Lovable ⇄ feature/lovable ──(PR, CI, auto-merge)──▶ main
              ▲                                                  │
              └──────────── Sync Lovable branch (merge) ─────────┘
```

- Varje Lovable-push till `feature/lovable` öppnar (eller uppdaterar) en PR med
  auto-merge. Den mergas till `main` så fort CI är grön.
- Efter squash-mergen mergar `sync-lovable-branch.yml` in `main` i `feature/lovable`
  med en vanlig merge commit. Ingen historik skrivs om, så Lovable påverkas inte, och
  nästa Lovable-PR innehåller bara nya ändringar. Synken sker också när andra
  feature-brancher mergas, så Lovable ser hela kodbasen.
- `feature/lovable` skyddas av rulesetet `lovable-branch-protection` (ingen radering,
  ingen force push).

### Konfigurera Lovable (gör detta innan rulesetet för main aktiveras)

1. Lovable-projektet → **Project settings → Git → GitHub** → öppna **branch picker**.
   Medan `main` är aktiv: skapa branchen `feature/lovable` (den skapas från den aktiva
   branchen). Finns den redan på GitHub: välj den.
2. Byt till `feature/lovable`. Lovable börjar direkt redigera och synka den branchen.
3. Gör en liten ändring i Lovable och kontrollera att commiten hamnar på
   `feature/lovable` (inte `main`) och att en PR skapas.

Du kan inte byta branch medan Lovable redigerar projektet.

### Om något går fel med Lovable

- **Lovable pushar till `lovable-sync`:** GitHub avvisade en push, oftast för att
  branchen hade nya commits som Lovable inte kunde lägga sig ovanpå. Merga
  `lovable-sync` in i `feature/lovable` med en **merge commit** (inte squash eller
  rebase) och radera sedan `lovable-sync`.
- **Synkjobbet misslyckas med konflikt eller "Manuell synk krävs":**
  ```sh
  git fetch origin
  git switch feature/lovable && git pull --ff-only
  git merge origin/main        # lös ev. konflikter
  git push origin feature/lovable
  ```
  Ändrade workflows (`.github/workflows/**`) på `main` kräver alltid detta manuella
  steg, eftersom appen saknar behörigheten _Workflows_.
- **Synkjobbet misslyckas vid push:** Lovable pushade samtidigt. Kör om jobbet
  (_Actions → Sync Lovable branch → Re-run_).
- **Lovable visar `lovable-fallback`:** `feature/lovable` har raderats. Återskapa den
  och välj den i branch picker.
- Skriv aldrig om historiken på `feature/lovable` (ingen force push, rebase eller amend).

## Inställningar att göra i GitHub (nodia)

Gör först steg 1–3 i `NodiaApi/CI.md` (appen skapas en gång och installeras på båda
repona; variabel, secret och säkerhetsinställningar görs i **detta** repo också). Sedan:

1. **Settings → General → Pull Requests**
   - ☐ Allow merge commits · ☑ Allow squash merging · ☐ Allow rebase merging
   - ☑ Always suggest updating pull request branches
   - ☑ **Allow auto-merge**
   - ☐ **Automatically delete head branches** – lämnas **avstängd** i detta repo så att
     `feature/lovable` aldrig raderas efter en merge. Rulesetet blockerar också radering,
     men GitHubs automatiska radering och rulesets har haft rapporterade avvikelser, så
     båda skydden används. Radera andra feature-brancher med _Delete branch_ på PR:en.
2. **Settings → Actions → General**
   - Workflow permissions: _Read repository contents and packages permissions_
   - ☐ Allow GitHub Actions to create and approve pull requests
   - Fork-PR:er: _Require approval for all external contributors_
3. **Konfigurera Lovable** enligt avsnittet ovan.
4. **Merga workflowen till main:** pusha `ci/pr-automation`, öppna PR manuellt och merga
   när `Typecheck, lint, test & build` är grön.
5. **Importera rulesets:** _Settings → Rules → Rulesets → New ruleset → Import a ruleset_
   - `.github/rulesets/main-protection.json`
   - `.github/rulesets/lovable-branch-protection.json`

   Kontrollera att _Bypass list_ är tom och _Enforcement status_ är _Active_ för båda.

6. **Verifiera** som i `NodiaApi/CI.md` och dessutom:
   - en Lovable-ändring ger en PR från `feature/lovable` med auto-merge
   - efter merge körs _Sync Lovable branch_ och `feature/lovable` finns kvar
   - försök radera `feature/lovable` på GitHub → ska nekas
