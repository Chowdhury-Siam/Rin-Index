# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

TypeScript, Hono, Svelte 5, Vite, Cloudflare Workers Static Assets. Node >=24 for tooling.

## Users

Public visitors browse, search, preview and download files. Signed-in administrators upload and manage the configured Google Drive tree. Confirmed by the user.

## Product Purpose

Rin Index is a typed, modular Google Drive file index running on Cloudflare Workers.

## Capabilities and Constraints

Browsing, scoped search, recursive folder-size estimates, media previews, Workspace exports, quota, link lists, folder uploads and admin management. Drive credentials stay in Worker Secrets. Streaming resumable uploads grow from 16 to 95 MiB. Remain compatible with Workers Free and bound recursive work and batches. No Tailwind or external component library. Public browsing is the default; existing private-index settings remain supported.

## Brand Commitments

Exact Amaterasu WebUI design system and the shell/layout specified by the user. Use the Rin Tohsaka-inspired ruby and black ribbon mark for the logo and favicon. Dark default, light counterpart, always-dark sidebar.

## Accessibility & Inclusion

Keyboard operation, visible focus, reduced-motion support, text contrast >=4.5:1, 44px touch controls and responsive bottom-sheet dialogs.
