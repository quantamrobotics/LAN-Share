const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 4000;
const ROOT_DIR = __dirname;
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");
const CLEANUP_THRESHOLD_DAYS = 21;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const uploadsMap = Object.create(null);

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function sanitizeFileName(name) {
    const baseName = path.basename(name || "file");
    return baseName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim() || "file";
}

function makeStoredName(uploadId, originalName) {
    return `${uploadId}__${sanitizeFileName(originalName)}`;
}

function getDisplayName(storedName) {
    const separatorIndex = storedName.indexOf("__");
    return separatorIndex >= 0 ? storedName.slice(separatorIndex + 2) : storedName;
}

function formatFileRecord(fileName, stats) {
    return {
        storedName: fileName,
        displayName: getDisplayName(fileName),
        size: stats.size,
        updatedAt: stats.mtime.toISOString()
    };
}

async function listUploadFiles() {
    const entries = await fs.promises.readdir(UPLOADS_DIR);
    const files = await Promise.all(entries.map(async (entry) => {
        const fullPath = path.join(UPLOADS_DIR, entry);
        const stats = await fs.promises.stat(fullPath);
        return formatFileRecord(entry, stats);
    }));

    return files
        .filter((file) => Number.isFinite(file.size))
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        const uploadId = String(req.headers["x-upload-id"] || Date.now().toString(36));
        const expectedSize = Number.parseInt(req.headers["x-upload-size"], 10);
        const storedName = makeStoredName(uploadId, file.originalname);

        uploadsMap[uploadId] = {
            expectedSize: Number.isFinite(expectedSize) ? expectedSize : null,
            storedName
        };

        cb(null, storedName);
    }
});

const upload = multer({ storage });

app.use(express.json());
app.use(express.static(ROOT_DIR));

app.get("/shared", (_req, res) => {
    res.sendFile(path.join(ROOT_DIR, "shared.html"));
});

app.get("/api/files", async (_req, res) => {
    try {
        const files = await listUploadFiles();
        res.json({ files });
    } catch (error) {
        res.status(500).json({ error: "Unable to load shared files." });
    }
});

app.post("/upload", upload.single("file"), async (req, res) => {
    const uploadId = String(req.headers["x-upload-id"] || "");
    if (uploadId) {
        delete uploadsMap[uploadId];
    }

    try {
        const savedFile = req.file ? await fs.promises.stat(req.file.path) : null;
        res.status(201).json({
            ok: true,
            file: req.file ? formatFileRecord(req.file.filename, savedFile) : null
        });
    } catch (error) {
        res.status(201).json({ ok: true });
    }
});

app.get("/files/:name", async (req, res) => {
    const safeName = path.basename(req.params.name);
    const fullPath = path.join(UPLOADS_DIR, safeName);

    if (safeName !== req.params.name) {
        res.status(400).send("Invalid file name.");
        return;
    }

    try {
        await fs.promises.access(fullPath, fs.constants.R_OK);
        res.download(fullPath, getDisplayName(safeName));
    } catch (error) {
        res.status(404).send("File not found.");
    }
});

app.post("/upload-abort", async (req, res) => {
    const uploadId = String(req.body?.id || "");
    if (!uploadId) {
        res.status(400).send("Missing upload id.");
        return;
    }

    let record = uploadsMap[uploadId];
    if (!record) {
        try {
            const files = await fs.promises.readdir(UPLOADS_DIR);
            const storedName = files.find((file) => file.startsWith(`${uploadId}__`));
            if (storedName) {
                record = { storedName, expectedSize: null };
            }
        } catch (error) {
            res.status(500).send("Unable to check uploads.");
            return;
        }
    }

    if (!record) {
        res.status(200).send("Not found");
        return;
    }

    const filePath = path.join(UPLOADS_DIR, record.storedName);

    try {
        const stats = await fs.promises.stat(filePath);
        const hasExpectedSize = Number.isFinite(record.expectedSize) && record.expectedSize > 0;
        const shouldDelete = hasExpectedSize ? stats.size < record.expectedSize : true;

        delete uploadsMap[uploadId];

        if (!shouldDelete) {
            res.status(200).send("Kept");
            return;
        }

        await fs.promises.unlink(filePath);
        res.status(200).send("Deleted");
    } catch (error) {
        delete uploadsMap[uploadId];

        if (error.code === "ENOENT") {
            res.status(200).send("Not found");
            return;
        }

        res.status(500).send("Unable to process aborted upload.");
    }
});

async function cleanOldUploads() {
    const fileNames = await fs.promises.readdir(UPLOADS_DIR);
    const maxAgeMs = CLEANUP_THRESHOLD_DAYS * 24 * 60 * 60 * 1000;
    const now = Date.now();

    await Promise.all(fileNames.map(async (fileName) => {
        const fullPath = path.join(UPLOADS_DIR, fileName);
        try {
            const stats = await fs.promises.stat(fullPath);
            if (now - stats.mtimeMs > maxAgeMs) {
                await fs.promises.unlink(fullPath);
            }
        } catch (error) {
            if (error.code !== "ENOENT") {
                console.error(`Cleanup failed for ${fileName}:`, error.message);
            }
        }
    }));
}

cleanOldUploads().catch((error) => {
    console.error("Initial cleanup failed:", error.message);
});

setInterval(() => {
    cleanOldUploads().catch((error) => {
        console.error("Scheduled cleanup failed:", error.message);
    });
}, CLEANUP_INTERVAL_MS);

app.listen(PORT, () => {
    console.log(`LAN File Share running at http://0.0.0.0:${PORT}`);
});
