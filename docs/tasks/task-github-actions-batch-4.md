# GitHub Actions Batch 4

## Goal and scope

Update the Docker, .NET Tool, and editor workflows in the fourth GitHub Actions batch. Keep the application's release triggers and package versions intact.

| Repository | Change | Verification |
| --- | --- | --- |
| empty-web | Upgrade checkout to v7, Docker login to v4, and Docker build and push to v7. | Observe the image build and registry push on master. |
| Jerry | Upgrade checkout to v7 in the Docker and .NET Tool workflows, and setup-dotnet to v6 in the tool workflow. | Observe both workflows on master. |
| Moonglade.Editor | Upgrade checkout and setup-node to v7 in both jobs in the [build workflow](../../.github/workflows/build.yml). | Observe the tests and build on main. Verify NuGet packaging in an isolated source copy. |

## Verification

- The workflow diffs match the requested Action upgrades.
- The local package check ran on December 8, 2026 with Node.js 26.14.0 and .NET SDK 11.0.100. npm ci and npm run pack:nuget produced Moonglade.Editor.StaticAssets 1.0.0. The package contains the editor JavaScript and CSS assets.
- The GitHub Actions build uses Node.js 24. The NuGet publish job runs on pushes to release. See the [workflow runs](https://github.com/EdiWang/Moonglade.Editor/actions/workflows/build.yml) for the remote results.
