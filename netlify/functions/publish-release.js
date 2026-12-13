
const crypto = require("crypto");

exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json"
  };

  const respond = (statusCode, data) => ({
    statusCode,
    headers,
    body: JSON.stringify(data)
  });

  if (event.httpMethod !== "POST") {
    return respond(405, { error: "Method not allowed" });
  }

  try {
    const password = process.env.OSMEDICAL_ADMIN_PASSWORD;
    const token = process.env.GITHUB_TOKEN;
    const supplied = event.headers["x-admin-password"];

    if (!password || !token) {
      return respond(500, {
        error: "Server configuration incomplete."
      });
    }

    const a = Buffer.from(supplied || "");
    const b = Buffer.from(password);

    if (
      a.length !== b.length ||
      !crypto.timingSafeEqual(a, b)
    ) {
      return respond(401, { error: "Incorrect admin password." });
    }

    const { version, downloadUrl, releaseNotes } =
      JSON.parse(event.body || "{}");

    if (!version || !downloadUrl) {
      return respond(400, {
        error: "Version and download URL are required."
      });
    }

    const url = new URL(downloadUrl);

    if (
      url.protocol !== "https:" ||
      ![
        "github.com",
        "objects.githubusercontent.com"
      ].includes(url.hostname)
    ) {
      return respond(400, {
        error: "Invalid GitHub download URL."
      });
    }

    const owner = "OSMEDICALAPP";
    const repo = "OsMedical-Website";
    const path = "release.json";

    const api =
      `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;

    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };

    const existing = await fetch(api, {
      headers: ghHeaders
    });

    let sha;

    if (existing.ok) {
      const old = await existing.json();
      sha = old.sha;
    } else if (existing.status !== 404) {
      return respond(502, {
        error: "Unable to read existing release."
      });
    }

    const release = {
      version: String(version).trim(),
      downloadUrl: url.toString(),
      releaseNotes: String(releaseNotes || "").slice(0, 5000),
      updatedAt: new Date().toISOString()
    };

    const content = Buffer.from(
      JSON.stringify(release, null, 2)
    ).toString("base64");

    const update = await fetch(api, {
      method: "PUT",
      headers: {
        ...ghHeaders,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: `Publish OsMedical ${release.version}`,
        content,
        ...(sha ? { sha } : {})
      })
    });

    const result = await update.json();

    if (!update.ok) {
      return respond(502, {
        error: result.message || "Publishing failed."
      });
    }

    return respond(200, {
      success: true,
      message: "Release published successfully.",
      release
    });

  } catch (error) {
    return respond(500, {
      error: "Server error. Check function configuration."
    });
  }
};
