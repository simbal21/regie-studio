# Security

Please report a vulnerability privately through GitHub: on the page of this repository open **Security**, then **Report a vulnerability**. Please do not open a public issue for it.

Tell me what an attacker could do, how to reproduce it and which version you use. I am one person and will answer as soon as I can.

Only the latest release gets fixes.

## Good to know

- regie runs on your machine with your rights. It starts Node, a headless browser, Python and ffmpeg.
- Scenes can contain JavaScript (things made of code, films as a program). Treat a scene file from a stranger like any other program: look at it before you run it.
- The setup scripts download packages and model weights from npm, PyPI, GitHub and Hugging Face. They only run when you start them.
