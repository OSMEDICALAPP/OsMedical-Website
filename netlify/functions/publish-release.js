
export default async (request, context) => {
  // Only allow POST requests
  if (request.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method not allowed" }),
      {
        status: 405,
        headers: { "Content-Type": "application/json" }
      }
    );
  }

  try {
    // Check admin password
    const adminPassword = Netlify.env.get("OSMEDICAL_ADMIN_PASSWORD");

    if (!adminPassword) {
      return new Response(
        JSON.stringify({ error: "Admin password is not configured." }),
        { status: 500 }
      );
    }

    const suppliedPassword = request.headers.get("x-admin-password");

    if (!suppliedPassword ||
        suppliedPassword !== adminPassword) {
      return new Response(
        JSON.stringify({ error: "Unauthorized access." }),
        { status: 401 }
      );
    }

    // Read release information
    const body = await request.json();

    const { version, downloadUrl, releaseNotes } = body;

    if (!version || !downloadUrl) {
      return new Response(
        JSON.stringify({
          error: "Version and download URL are required."
        }),
        { status: 400 }
      );
    }

    // Validate download URL
    let parsedUrl;

    try {
      parsedUrl = new URL(downloadUrl);
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid download URL." }),
        { status: 400 }
      );
    }

    if (
      parsedUrl.protocol !== "https:" ||
      parsedUrl.hostname !== "github.com" &&
      parsedUrl.hostname !== "objects.githubusercontent.com"
    ) {
      return new Response(
        JSON.stringify({
          error: "Download must use an approved HTTPS GitHub URL."
        }),
        { status: 400 }
      );
    }

    // Check GitHub token
    const token = Netlify.env.get("GITHUB_TOKEN");

    if (!token) {
      return new Response(
        JSON.stringify({ error: "GitHub token is not configured." }),
        { status: 500 }
      );
    }

    const owner = "OSMEDICALAPP";
    const repo = "OsMedical-Website";
    const path = "release.json";

    // Get existing release file
    const apiUrl =
      `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };

    const existing = await fetch(apiUrl, { headers });

    let sha;

    if (existing.ok) {
      const data = await existing.json();
      sha = data.sha;
    } else if (existing.status !== 404) {
      return new Response(
        JSON.stringify({ error: "Could not access release file." }),
        { status: 502 }
      );
    }

    // Prepare published release information
    const release = {
      version: String(version).trim(),
      downloadUrl: parsedUrl.toString(),
      releaseNotes: String(releaseNotes || "").slice(0, 5000),
      updatedAt: new Date().toISOString()
    };

    const encoded = btoa(
      unescape(
        encodeURIComponent(JSON.stringify(release, null, 2))
      )
    );

    const update = await fetch(apiUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: `Publish OsMedical release ${release.version}`,
        content: encoded,
        ...(sha ? { sha } : {})
      })
    });

    const result = await update.json();

    if (!update.ok) {
      return new Response(
        JSON.stringify({
          error: result.message || "Release publishing failed."
        }),
        { status: 502 }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "OsMedical release published successfully.",
        release
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" }
      }
    );

  } catch (error) {
    return new Response(
      JSON.stringify({
        error: "Server error while publishing release."
      }),
      { status: 500 }
    );
  }
};
