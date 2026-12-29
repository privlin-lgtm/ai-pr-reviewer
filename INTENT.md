# Intent

## Purpose

A GitHub App that reviews pull requests. It comments on specific changed lines, gives each pull request a risk score that can be explained, and keeps a history of past reviews. It is a portfolio-scale project: a small, reliable system matters more than a long feature list.

## What it must do

- **Never lose or silently skip work.** Jobs survive a crash, retries are capped, and a review says when it could not cover every file.
- **Let plain code decide wherever it can.** Code handles the limits, risk score, citation checks and choice of comments to post. The model only judges the diff it is given.
- **Treat model output and pull request content as untrusted.** Both are fenced, validated and cleaned before anything reaches GitHub.
- **Fail closed.** Visitors who are not signed in see no data, and a disabled repository is not reviewed.

## What it must not do

- Approve, request changes on, merge or push to a pull request. It only comments.
- Run code from a pull request.
- Index whole repositories. It reads a short list of guidance documents only.
- Show sample data as if it were real.

## What we can claim

Describe only what the code, the tests and the demo show. The demo uses fixed sample data. Review quality has not been measured on real pull requests, so make no claim about accuracy, bugs caught or time saved.

## Where to read more

- [README.md](README.md): setup, operations and limitations
- [ARCHITECTURE.md](ARCHITECTURE.md): design and data flow
- [AGENTS.md](AGENTS.md): commands and rules for coding agents
