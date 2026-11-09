# Marketing deployment discovery

## Execution update

After the user authorized execution, the authenticated CLI created dataset `development` in project `ls1p5cep` on November 4, 2026, US/Central. An API read confirmed `aclMode=public`. This dataset is for public editorial fixtures and drafts, not private customer or warehouse records. The observations below retain the pre-execution baseline. No production dataset or deployment was changed.

The repository's Origin remote is an inbound mirror. Its GitHub source of truth is [Pharoh-Ramses/total-health-supply](https://github.com/Pharoh-Ramses/total-health-supply), confirmed by the mirror's repository node ID through GitHub. Create migration PRs against that source repository without changing mirror ownership.

These are read-only CLI observations from the logged-in environment on November 4, 2026, US/Central. No project, dataset, deployment, environment variable, or domain was changed. No secret values were retrieved or written into this document.

## Vercel

The authenticated account is `ramsesangles`. Both THS projects belong to the Rume Health team, whose CLI scope is `rume-health-08ebf027`.

| Project | ID | Root | Runtime |
| --- | --- | --- | --- |
| total-health-supply | `prj_gp0bPhLpclBufcimD3RxBWgUhpaM` | `apps/web` | Node.js 24.x |
| total-health-supply-wms | `prj_pekM54UCMCQNnvZbaQ4fD0N9bEfi` | `apps/wms` | Node.js 24.x |

The [storefront production alias](https://total-health-supply.vercel.app/) resolves to deployment `dpl_Hp23PcRwbygWq7UcBu3RSamipvWe`. Vercel reports that deployment as Ready and production-targeted. Its immutable URL is [the inspected deployment](https://total-health-supply-7n3hf6ugc-rume-health-08ebf027.vercel.app). It was created on October 27, 2026, at 22:42:17 Central time. This establishes the deployed target, not its source equality with the local working tree or correctness of every feature.

The team project listing contains the existing storefront and WMS projects. It does not contain a separate THS marketing project. The migration still needs a Vercel project rooted at `apps/marketing`.

The storefront environment listing contains these relevant entries:

- Sanity project ID and dataset variables exist for Preview and Production. Their values were not retrieved, so their relationship to the inspected Sanity project is unverified.
- Convex, Square, and Clerk entries exist. These remain with the shop as appropriate.
- `SENDGRID_API_KEY` is listed for Production. The listing does not show it for Preview. Presence does not prove provider delivery or correct sender setup.
- Legacy Payload, database, WooCommerce, and storage entries remain configured. Do not copy them wholesale into marketing or delete them without tracing current consumers.

The earlier audit's missing-email-key behavior is a source finding. This inspection does not establish that production contact requests hit that missing-key branch. Test preview delivery separately with a controlled mailbox.

## Sanity

The usable invocation in this shell is `bunx --bun sanity`. There is no standalone `sanity` binary on PATH. The CLI reports version `@sanity/cli/8.27.0` and uses the existing login successfully.

- Organization is Rume Health, ID `ogvkETZdz`.
- Project is [Total Health Supply](https://www.sanity.io/manage/project/ls1p5cep), ID `ls1p5cep`.
- The authenticated project API confirms `organizationId=ogvkETZdz` and `isDisabled=false`.
- Both `datasets list` and the authenticated datasets API return no datasets.
- Existing CORS origins are `http://localhost:3333`, `http://localhost:3000`, and `https://total-health-supply.vercel.app`.

There is no dataset content to inventory in this project yet. Before CMS integration, create a development dataset in this existing project and confirm permissions for its intended editors. Add the selected marketing development and preview origins deliberately. Check credential permissions before enabling authenticated preview. Dataset visibility and production dataset naming remain configuration decisions; do not infer them from an existing environment-variable name.

The proposed `apps/marketing` dev port is 3002, which is not in the current CORS listing. A same-origin Studio can reduce cross-origin requirements, but the actual preview flow still needs validation. Do not enable broad credentialed wildcards.

## Reproduce the inspection

These commands read metadata using existing CLI authentication:

```bash
vercel project ls --scope rume-health-08ebf027
vercel project inspect total-health-supply --scope rume-health-08ebf027
vercel project inspect total-health-supply-wms --scope rume-health-08ebf027
vercel inspect https://total-health-supply.vercel.app --scope rume-health-08ebf027
bunx --bun sanity organizations get ogvkETZdz
bunx --bun sanity api 'projects/{projectId}' --project ls1p5cep --method GET
bunx --bun sanity datasets list --project ls1p5cep
bunx --bun sanity api 'projects/{projectId}/datasets' --project ls1p5cep --method GET
bunx --bun sanity cors list --project ls1p5cep
```

Environment discovery used `vercel env ls` without `--json` or a pull. Do not use a secret-revealing output mode to reproduce a metadata-only check.
