module.exports = function(eleventyConfig) {
  const passthrough = [
    "index.html","mobile.html","404.html",
    "site.css","home.css","chat.css","booking.css","service.css",
    "booking.js","booking-times.js","chat.js","menu.js",
    "images","logo.png","logo-mark.png","logo-wordmark.png","logo-footer.webp","logo-mark.webp","moonshine-logo.png","moonshine-logo.webp",
    "whatsapp-logo.svg","whatsapp-logo-white.svg","favicon.ico","favicon.png","og-image.jpg","site.webmanifest","robots.txt","sitemap.xml","llms.txt"
  ];
  passthrough.forEach(p => eleventyConfig.addPassthroughCopy(p));
  return { dir: { input: "src", output: "_site", includes: "_includes" }, templateFormats: ["njk"] };
};
