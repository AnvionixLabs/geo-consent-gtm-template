# Setting up the Tag Manager test

About 10 minutes, once. Until then `.github/workflows/gtm-test.yml` says "not set up yet" and is skipped, and a
release needs the "Ship without the real Tag Manager test" box.

GitHub Actions gets no stored key. It proves which repository and environment it runs in (Workload Identity
Federation), and Google gives it a 15-minute token for a service account that can open **one container, the test
one**, and nothing in Google Cloud.

## 1. The test container (Tag Manager)

1. Best in an account of its own: [tagmanager.google.com](https://tagmanager.google.com) → **Create account**.
   Container name exactly `geo-consent template CI test`, target platform **Web**. The test refuses any other name.
2. Leave it empty and never put it on a website: each run publishes a version of it.
3. Note three ids. **Admin → Container settings** shows the public id (`GTM-…`). The address of the workspace shows
   the other two: `…/container/accounts/ACCOUNT_ID/containers/CONTAINER_ID/workspaces/…`.

## 2. Google Cloud

In [Cloud Shell](https://shell.cloud.google.com) or a terminal with `gcloud` signed in. A project of its own keeps
this apart from everything else; it needs no billing account. Choose a free project id for the first line.

```sh
PROJECT=choose-a-project-id
REPO=AnvionixLabs/geo-consent-gtm-template
REPO_ID=1493786561   # gh api repos/$REPO --jq .id

gcloud projects create "$PROJECT"
gcloud services enable tagmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com iam.googleapis.com --project "$PROJECT"
gcloud iam service-accounts create gtm-template-test --project "$PROJECT" --display-name "GTM template test"

gcloud iam workload-identity-pools create github --project "$PROJECT" --location global
gcloud iam workload-identity-pools providers create-oidc geo-consent-template --project "$PROJECT" --location global \
  --workload-identity-pool github --issuer-uri https://token.actions.githubusercontent.com \
  --attribute-mapping "google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
  --attribute-condition "assertion.repository_id == '$REPO_ID' && assertion.environment == 'gtm-test' && (assertion.ref == 'refs/heads/main' || assertion.ref.startsWith('refs/tags/v'))"

# PERMISSION_DENIED just after creating the project: wait a minute and run the two commands above again.
NUMBER=$(gcloud projects describe "$PROJECT" --format 'value(projectNumber)')
ACCOUNT="gtm-template-test@$PROJECT.iam.gserviceaccount.com"
gcloud iam service-accounts add-iam-policy-binding "$ACCOUNT" --project "$PROJECT" \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID"
```

The service account gets no role on the project, and no key is created.

## 3. Let the service account into the test container

Tag Manager's own screen refuses a new service account ("This email doesn't match a Google Account"), so add it with
the API. Open [user_permissions.create](https://developers.google.com/tag-platform/tag-manager/api/reference/rest/v2/accounts.user_permissions/create)
→ **Try it!**, signed in as an administrator of the Tag Manager account:

- `parent`: `accounts/ACCOUNT_ID`
- the request body, with the service account's address (`echo "$ACCOUNT"`):

```json
{
  "emailAddress": "gtm-template-test@PROJECT.iam.gserviceaccount.com",
  "accountAccess": { "permission": "user" },
  "containerAccess": [{ "containerId": "CONTAINER_ID", "permission": "publish" }]
}
```

**Execute**, allow it, and look for `200`. Name no other container and never use `admin`. You can take the page's own
access back afterwards under [Google Account → connections](https://myaccount.google.com/connections).

## 4. GitHub

The environment comes before the variables: with the variables set, the next run uses it.

1. **Settings → Environments → New environment** → `gtm-test`. Under **Deployment branches and tags** choose
   **Selected branches and tags** and add the branch `main` and the tag `v*`.
2. The variables (none is a secret), in the same terminal, or under **Settings → Secrets and variables → Actions →
   Variables**:

```sh
gh variable set GTM_TEST_ACCOUNT_ID --repo "$REPO" --body ACCOUNT_ID
gh variable set GTM_TEST_CONTAINER_ID --repo "$REPO" --body CONTAINER_ID
gh variable set GTM_TEST_PUBLIC_ID --repo "$REPO" --body GTM-XXXXXXX
gh variable set GCP_SERVICE_ACCOUNT --repo "$REPO" --body "$ACCOUNT"
gh variable set GCP_WIF_PROVIDER --repo "$REPO" --body "projects/$NUMBER/locations/global/workloadIdentityPools/github/providers/geo-consent-template"
```

## 5. Try it

**Actions → Tag Manager test → Run workflow**, on `main`. It takes up to 25 minutes: `gtm.js` is cached for 15.
If signing in fails with "permission denied", wait five minutes: new permissions take a while to apply.

To switch the test off again, delete any one of the variables.

## If you later protect `main`

The release pushes `metadata.yaml` to `main` as `github-actions[bot]`. A rule that requires a check on every commit
would refuse that push; the package repository's `publish.yml` shows the way around it.
