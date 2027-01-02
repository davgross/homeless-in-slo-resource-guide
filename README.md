# VivaSLO

**[VivaSLO.org](https://vivaslo.org/)** is a free guide to surviving homelessness in San Luis Obispo County, California.
It helps people who are homeless, or at risk of it, find shelter, food, health care, legal help, and other services.

- **English and Spanish:** readers can switch languages at any time.
- **Made for phones:** it also works on tablets and computers, and nobody needs an account.
- **Works offline:** after the first visit, people can read the guide without an internet connection.

VivaSLO is a project of [Shower the People](https://showerthepeopleslo.org/), a nonprofit organization that serves people experiencing homelessness in the county.

## Report a problem or suggest a change

If you find information that is wrong, missing, or out of date, please tell us.
You do not need a GitHub account: use the 💬 button on [VivaSLO.org](https://vivaslo.org/).
If you use GitHub, you can also [open an issue](https://github.com/davgross/homeless-in-slo-resource-guide/issues).

## Contribute

We welcome help with research, writing, Spanish translation, accessibility testing, and code.
Start with [How to Contribute to VivaSLO](CONTRIBUTING.md).

Changes merged to the `main` branch go live on VivaSLO.org automatically.

## What is in this repository

| Where | What |
|---|---|
| [Resource guide.md](Resource%20guide.md) | The guide itself, organized by topic ([Spanish](Resource%20guide_es.md)) |
| [Directory.md](Directory.md) | Contact information, hours, and locations for agencies and programs ([Spanish](Directory_es.md)) |
| [About.md](About.md) | How to use and install the app, and background on the project ([Spanish](About_es.md)) |
| [web-app/](web-app/) | The progressive web app that displays the guide |
| [scripts/](scripts/) | Tools that check the content, such as the link checker |
| [monitoring/](monitoring/) | Setup for watching source web pages for changes |

## Run the web app on your computer

You need [Node.js](https://nodejs.org/) 22.22 or later in the 22 series, or 24.8 or later.

```bash
cd web-app
npm install
npm run dev
```

Then open the address that it prints.

## More documentation

- [Web app README](web-app/README.md): setup, tests, and deployment
- [Architecture](web-app/ARCHITECTURE.md): how the code works
- [Workflows and checks](.github/WORKFLOWS.md): what runs on pull requests and on a schedule
- [Accessibility status](ACCESSIBILITY_AUDIT.md): what has been tested, and what still needs testing

## License

Copyright © 2025 Shower the People. All rights reserved.
See [LICENSE](LICENSE), and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for the open-source components that the app uses.
