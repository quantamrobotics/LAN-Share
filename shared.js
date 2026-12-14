const fileList = document.getElementById("fileList");
const emptyState = document.getElementById("emptyState");
const libraryTitle = document.getElementById("libraryTitle");
const libraryHost = document.getElementById("libraryHost");
const refreshFiles = document.getElementById("refreshFiles");

function formatBytes(bytes) {
    if (!bytes) {
        return "0 B";
    }

    const units = ["B", "KB", "MB", "GB", "TB"];
    const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / 1024 ** exponent;
    return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

function formatDate(value) {
    return new Date(value).toLocaleString();
}

async function copyText(text, button) {
    try {
        await navigator.clipboard.writeText(text);
        const original = button.textContent;
        button.textContent = "Copied";
        setTimeout(() => {
            button.textContent = original;
        }, 1400);
    } catch (error) {
        window.prompt("Copy this link:", text);
    }
}

function createFileCard(file) {
    const card = document.createElement("article");
    card.className = "file-card";

    const meta = document.createElement("div");
    meta.className = "file-meta";

    const title = document.createElement("h3");
    title.className = "file-name";
    title.textContent = file.displayName;

    const details = document.createElement("p");
    details.className = "file-details";
    details.textContent = `${formatBytes(file.size)} | Updated ${formatDate(file.updatedAt)}`;

    meta.append(title, details);

    const actions = document.createElement("div");
    actions.className = "file-actions";

    const download = document.createElement("a");
    download.className = "btn btn-primary";
    download.href = `/files/${encodeURIComponent(file.storedName)}`;
    download.download = file.displayName;
    download.textContent = "Download";

    const copy = document.createElement("button");
    copy.className = "btn btn-secondary";
    copy.type = "button";
    copy.textContent = "Copy Link";
    copy.addEventListener("click", () => {
        const directUrl = `${location.origin}/files/${encodeURIComponent(file.storedName)}`;
        copyText(directUrl, copy);
    });

    actions.append(download, copy);
    card.append(meta, actions);

    return card;
}

async function loadFiles() {
    libraryHost.textContent = location.origin.replace(/^https?:\/\//, "");
    fileList.innerHTML = "";

    try {
        const response = await fetch("/api/files");
        if (!response.ok) {
            throw new Error("Unable to fetch files");
        }

        const payload = await response.json();
        const files = payload.files;
        libraryTitle.textContent = `${files.length} ${files.length === 1 ? "file" : "files"}`;
        emptyState.hidden = files.length > 0;

        files.forEach((file) => {
            fileList.append(createFileCard(file));
        });
    } catch (error) {
        emptyState.hidden = false;
        libraryTitle.textContent = "Unable to load files";
        emptyState.querySelector("h3").textContent = "Something went wrong";
        emptyState.querySelector("p").textContent = "Refresh the page and make sure the host server is still running.";
    }
}

refreshFiles.addEventListener("click", loadFiles);
loadFiles();
