import { categories } from "./categories";

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://blog.1000hyehyang.me"
).replace(/\/+$/, "");

export const siteConfig = {
  name: "1000hyehyang Blog",
  shortName: "Blog",
  title: "1000hyehyang's Blog",
  description: "배우고, 만들고, 살아가며 남기는 기록",
  url: siteUrl,
  author: {
    name: "1000hyehyang",
    nickname: "천혜향",
    avatar: "/blog-profile.png",
    hoverAvatar: "/blog-profile-hover.png",
    bio: "WELCOME! (o゜▽゜)o☆",
  },
  showHomeArtGallery: false,
  navigation: categories,
  socialLinks: {
    github: "https://github.com/1000hyehyang",
    email: "ducogus12@gmail.com",
    portfolio: "https://www.1000hyehyang.me/",
  },
  defaultImage: "/og-blog.png",
} as const;

export function getCategoryNavigation(category: string) {
  return siteConfig.navigation.find((item) => item.category === category);
}

export function getPublicCategories() {
  return siteConfig.navigation.filter((item) => !item.hidden);
}

export function getPublicCategory(category: string) {
  return getPublicCategories().find((item) => item.category === category);
}
