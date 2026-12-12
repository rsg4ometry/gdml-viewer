// Fills in the download buttons from the latest release. The Pages workflow
// writes release.json next to this file; without it (local preview) the
// GitHub API is asked instead. If both fail, the links keep pointing at the
// releases page.
(function () {
  "use strict";

  var REPO = "rsg4ometry/gdml-viewer";
  var RELEASES = "https://github.com/" + REPO + "/releases/latest";

  // Which installers to offer, in order, per platform.
  var FILES = {
    windows: [
      { re: /_x64-setup\.exe$/i, label: "Installer (.exe)" },
      { re: /\.msi$/i, label: "MSI package (.msi)" },
    ],
    macos: [
      { re: /_aarch64\.dmg$/i, label: "Apple Silicon (.dmg)" },
      { re: /_x64\.dmg$/i, label: "Intel (.dmg)" },
    ],
    linux: [
      { re: /\.AppImage$/i, label: "AppImage, any distribution" },
      { re: /\.deb$/i, label: "Debian / Ubuntu (.deb)" },
      { re: /\.rpm$/i, label: "Fedora / openSUSE (.rpm)" },
    ],
  };
  var OS_LABEL = { windows: "Windows", macos: "macOS", linux: "Linux" };

  function detectOs() {
    var p = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "") + " " + navigator.userAgent;
    if (/win/i.test(p)) return "windows";
    if (/iphone|ipad|android/i.test(p)) return null;
    if (/mac/i.test(p)) return "macos";
    if (/linux|x11/i.test(p)) return "linux";
    return null;
  }

  function size(bytes) {
    return bytes ? (bytes / 1048576).toFixed(1) + " MB" : "";
  }

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    (children || []).forEach(function (c) {
      e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return e;
  }

  function fallbackLinks() {
    document.querySelectorAll("[data-files]").forEach(function (box) {
      box.replaceChildren(el("a", { class: "file", href: RELEASES }, ["Latest release on GitHub", el("small", {}, ["→"])]));
    });
  }

  function render(rel) {
    var assets = rel.assets || [];
    var picks = {};
    Object.keys(FILES).forEach(function (os) {
      picks[os] = [];
      FILES[os].forEach(function (f) {
        var a = assets.filter(function (x) { return f.re.test(x.name); })[0];
        if (a) picks[os].push({ label: f.label, url: a.url, size: a.size, name: a.name });
      });
      var box = document.querySelector('[data-files="' + os + '"]');
      if (!picks[os].length) {
        box.replaceChildren(el("a", { class: "file", href: rel.url || RELEASES }, ["See the release page", el("small", {}, ["→"])]));
        return;
      }
      box.replaceChildren.apply(box, picks[os].map(function (p) {
        return el("a", { class: "file", href: p.url, title: p.name }, [p.label, el("small", {}, [size(p.size)])]);
      }));
    });

    var version = (rel.tag || "").replace(/^v/, "");
    var date = rel.publishedAt ? new Date(rel.publishedAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
    var meta = document.getElementById("release-meta");
    meta.replaceChildren(
      "Version " + version + (date ? " · " + date : "") + " · MIT licensed · ",
      el("a", { href: rel.url || RELEASES }, ["Release notes"])
    );
    document.getElementById("download-lede").textContent = "Installers for version " + version + (date ? ", released " + date : "") + ".";

    var os = detectOs();
    if (os && picks[os].length) {
      var first = picks[os][0];
      document.getElementById("primary-download").href = first.url;
      document.getElementById("primary-label").textContent =
        "Download for " + OS_LABEL[os] + (os === "macos" ? " (Apple Silicon)" : "");
      document.querySelector('.dl[data-os="' + os + '"]').classList.add("current");
      if (os === "macos" && picks.macos[1]) {
        meta.appendChild(document.createTextNode(" · "));
        meta.appendChild(el("a", { href: picks.macos[1].url }, ["Intel Mac?"]));
      }
    }
  }

  function fromApi() {
    return fetch("https://api.github.com/repos/" + REPO + "/releases/latest")
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        return {
          tag: d.tag_name,
          url: d.html_url,
          publishedAt: d.published_at,
          assets: (d.assets || []).map(function (a) { return { name: a.name, url: a.browser_download_url, size: a.size }; }),
        };
      });
  }

  fetch("release.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch(fromApi)
    .then(render)
    .catch(fallbackLinks);
})();
