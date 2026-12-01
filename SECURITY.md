# Security policy

## Report a vulnerability

Please report vulnerabilities privately. Do not open a public issue, a public pull request or a discussion for a vulnerability.

Use one of these:

- GitHub private vulnerability reporting: open the Security tab of this repository and choose "Report a vulnerability".
- Email security@testosaurus.dev.

## What to include

- What the problem is and which component it affects (the SDK, the Worker, the dashboard, the MCP server, the docs site).
- The steps to reproduce it, with a minimal proof of concept if you have one.
- The version or commit, and whether you tested the hosted service or a self-hosted install.
- The impact as you see it, for example which data an attacker can read or change.
- How to reach you, and whether you want to be credited.

Do not send real customer data, and do not include more data than you need to show the problem.

## Scope

In scope:

- The code in this repository.
- The hosted service at https://testosaurus.dev, including the dashboard, the API, the MCP server and the widget script.

Out of scope:

- Social engineering of staff, customers or testers, including phishing.
- Volumetric denial of service, and automated scanner output without a demonstrated impact.
- Findings that need an already compromised account, device or browser.
- Problems in a self-hosted install that come from its own configuration or infrastructure, unless the code makes the unsafe setup easy.
- Third-party services that we use but do not run.

## Safe harbour

We will not take legal action against you for security research on the hosted service or this code when you act in good faith. That means you:

- stay within the scope above;
- test only against your own accounts and data;
- stop and report as soon as you can see data that is not yours, and do not keep, copy or share it;
- do not degrade the service for others, and do not run denial of service tests;
- give us a reasonable time to fix the problem before you disclose it.

This is not a licence to break the law, and it does not bind third parties.

## What to expect

Testosaurus is run by a small team. We will:

- acknowledge your report within 5 business days;
- tell you what we found and what we plan to do, as soon as we know;
- fix confirmed problems as quickly as their severity and our capacity allow;
- credit you in the release notes if you want, once a fix is out.

We cannot promise a fixed fix time. We will tell you if a report is taking longer than we would like.

## Bounty

We do not run a bug bounty programme and cannot pay for reports. We value them and will thank you.

## Supported versions

Security fixes go to the default branch (`master`) and to the hosted service. Self-hosted installs should stay close to `master`.
