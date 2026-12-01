// Classic (non-module) script: shows a help banner if the page was opened via file://,
// where browsers refuse to load ES modules.
if (location.protocol === "file:") document.getElementById("fileWarning").classList.remove("hidden");
