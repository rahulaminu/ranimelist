/** @type {import('next').NextConfig} */
const nextConfig = {
    images: {
        remotePatterns: [
            {
                hostname: "cdn.myanimelist.net"
            },
            {
                hostname: "**.anilist.co"
            },
            {
                hostname: "avatars.githubusercontent.com"
            }
        ]
    },
}



export default nextConfig;
