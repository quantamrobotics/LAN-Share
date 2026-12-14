const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const progressBar = document.getElementById("progressBar");
const statusText = document.getElementById("status");
const progressValue = document.getElementById("progressValue");
const uploadState = document.getElementById("uploadState");
const selectFileButton = document.getElementById("selectFileButton");
const sharedCount = document.getElementById("sharedCount");
const shareAddress = document.getElementById("shareAddress");

let currentXhr = null;
let currentUploadId = null;
let currentUploadName = null;

function formatPercent(value) {
    return `${Math.max(0, Math.min(100, Math.round(value)))}%`;
}

function setStatus(message, detail = "0%") {
    statusText.textContent = message;
    progressValue.textContent = detail;
}

function setUploadVisualState(state) {
    dropZone.dataset.state = state;
    if (state === "uploading") {
        uploadState.textContent = "Uploading";
    } else if (state === "done") {
        uploadState.textContent = "Completed";
    } else if (state === "error") {
        uploadState.textContent = "Retry";
    } else {
        uploadState.textContent = "Ready";
    }
}

function resetUploadUi() {
    currentXhr = null;
    currentUploadId = null;
    currentUploadName = null;
    progressBar.style.width = "0%";
    setUploadVisualState("idle");
}

function formatSharedAddress() {
    return location.origin.replace(/^https?:\/\//, "");
}

async function loadDashboardStats() {
    shareAddress.textContent = formatSharedAddress();

    try {
        const response = await fetch("/api/files");
        if (!response.ok) {
            throw new Error("Unable to load file list");
        }

        const payload = await response.json();
        sharedCount.textContent = String(payload.files.length);
    } catch (error) {
        sharedCount.textContent = "--";
    }
}

async function notifyAbort(uploadId) {
    if (!uploadId) {
        return;
    }

    try {
        await fetch("/upload-abort", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: uploadId })
        });
    } catch (error) {
        console.error(error);
    }
}

function openFilePicker() {
    fileInput.click();
}

function handleFiles(fileList) {
    const file = fileList?.[0];
    if (file) {
        uploadFile(file);
    }
}

function uploadFile(file) {
    if (!file || currentXhr) {
        return;
    }

    const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    currentUploadId = uploadId;
    currentUploadName = file.name;

    const formData = new FormData();
    formData.append("file", file);

    const xhr = new XMLHttpRequest();
    currentXhr = xhr;
    xhr.open("POST", "/upload");
    xhr.setRequestHeader("X-Upload-Id", uploadId);
    xhr.setRequestHeader("X-Upload-Size", String(file.size));

    setUploadVisualState("uploading");
    setStatus(`Uploading ${file.name}`, "0%");

    xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) {
            return;
        }

        const percent = (event.loaded / event.total) * 100;
        progressBar.style.width = `${percent}%`;
        setStatus(`Uploading ${file.name}`, formatPercent(percent));
    };

    xhr.onload = async () => {
        if (xhr.status < 200 || xhr.status >= 300) {
            xhr.onerror();
            return;
        }

        progressBar.style.width = "100%";
        setUploadVisualState("done");
        setStatus(`${file.name} uploaded successfully`, "100%");
        await loadDashboardStats();

        setTimeout(() => {
            resetUploadUi();
            setStatus("Waiting for a file...", "0%");
        }, 1200);
    };

    xhr.onerror = () => {
        setUploadVisualState("error");
        setStatus(`Upload failed for ${file.name}`, "Try again");
        currentXhr = null;
        currentUploadId = null;
        currentUploadName = null;
    };

    xhr.onabort = async () => {
        const abortedId = currentUploadId;
        setUploadVisualState("error");
        setStatus(`Upload canceled for ${currentUploadName || "file"}`, "Canceled");
        resetUploadUi();
        await notifyAbort(abortedId);
    };

    xhr.send(formData);
}

dropZone.addEventListener("click", openFilePicker);
dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openFilePicker();
    }
});

selectFileButton.addEventListener("click", openFilePicker);
fileInput.addEventListener("change", () => handleFiles(fileInput.files));

dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (currentXhr) {
        return;
    }

    dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragover");
    handleFiles(event.dataTransfer.files);
});

window.addEventListener("beforeunload", (event) => {
    if (!currentXhr) {
        return;
    }

    event.preventDefault();
    event.returnValue = "";
});

document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
        loadDashboardStats();
    }
});

loadDashboardStats();
setStatus("Waiting for a file...", "0%");
