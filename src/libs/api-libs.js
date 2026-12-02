const jikanBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "https://api.jikan.moe/v4"
const anilistEndpoint = "https://graphql.anilist.co"

const TIMEOUT_MS = 6000
const MAX_ATTEMPTS = 2
const CACHE_SECONDS = 3600
const JIKAN_COOLDOWN_MS = 5 * 60 * 1000

// Selama Jikan mati, jangan menunggu timeout di setiap request
let jikanAvailableAt = 0

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const emptyResponse = () => ({ data: [], pagination: null })

const fetchFromJikan = async (resource, query = "") => {
    if (Date.now() < jikanAvailableAt) return null

    const url = `${jikanBaseUrl}/${resource}${query ? `?${query}` : ""}`
    let lastError
    let jikanDown = true

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            const response = await fetch(url, {
                signal: AbortSignal.timeout(TIMEOUT_MS),
                next: { revalidate: CACHE_SECONDS },
            })

            if (response.ok) {
                return await response.json()
            }

            lastError = new Error(`Jikan API merespons ${response.status}`)

            // 4xx selain 429 berarti API hidup, hanya requestnya yang salah
            if (response.status !== 429 && response.status < 500) {
                jikanDown = false
                break
            }
        } catch (error) {
            lastError = error
        }

        if (attempt < MAX_ATTEMPTS) {
            await sleep(500 * attempt)
        }
    }

    if (jikanDown) {
        jikanAvailableAt = Date.now() + JIKAN_COOLDOWN_MS
    }

    console.error(`Gagal mengambil data dari ${url}:`, lastError?.message || lastError)
    return null
}

const mediaFields = `
    id
    idMal
    title { romaji english native }
    coverImage { extraLarge large }
    averageScore
    popularity
    episodes
    seasonYear
    description
    trailer { id site }
    format
    status
`

const anilistRequest = async (query, variables) => {
    const response = await fetch(anilistEndpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        next: { revalidate: CACHE_SECONDS },
    })

    if (!response.ok) {
        throw new Error(`AniList merespons ${response.status}`)
    }

    const result = await response.json()

    if (result.errors?.length) {
        throw new Error(result.errors.map((error) => error.message).join(", "))
    }

    return result.data
}

const stripHtml = (html = "") =>
    html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()

// Ubah bentuk data AniList menjadi bentuk response Jikan
const mapAniListMedia = (media, position) => ({
    mal_id: media.idMal ?? media.id,
    title: media.title?.romaji || media.title?.english || media.title?.native || "",
    title_english: media.title?.english ?? null,
    year: media.seasonYear ?? null,
    type: media.format ?? null,
    status: media.status ?? null,
    episodes: media.episodes ?? null,
    score: typeof media.averageScore === "number" ? media.averageScore / 10 : null,
    members: media.popularity ?? null,
    rank: position ?? null,
    scores: null,
    synopsis: media.description ? stripHtml(media.description) : "",
    images: {
        jpg: { image_url: media.coverImage?.large ?? media.coverImage?.extraLarge ?? "" },
        webp: { image_url: media.coverImage?.extraLarge ?? media.coverImage?.large ?? "" },
    },
    trailer: {
        youtube_id: media.trailer?.site === "youtube" ? media.trailer.id : null,
    },
})

const mapPagination = (pageInfo) => ({
    last_visible_page: pageInfo?.lastPage ?? null,
    current_page: pageInfo?.currentPage ?? null,
    has_next_page: pageInfo?.hasNextPage ?? false,
})

const anilistPageQuery = (filters) => `
    query ($page: Int, $perPage: Int${filters.variables}) {
        Page(page: $page, perPage: $perPage) {
            pageInfo { currentPage lastPage hasNextPage }
            media(${filters.arguments}) { ${mediaFields} }
        }
    }
`

const fetchFromAniList = async (resource, query = "") => {
    const params = new URLSearchParams(query)
    const page = Math.max(1, Number(params.get("page")) || 1)
    const perPage = Math.min(50, Math.max(1, Number(params.get("limit")) || 10))
    const search = params.get("q")

    try {
        // Daftar anime: populer, rekomendasi, dan hasil pencarian
        const listFilters = {
            "top/anime": { arguments: "type: ANIME, sort: SCORE_DESC, isAdult: false", variables: "" },
            "recommendations/anime": { arguments: "type: ANIME, sort: TRENDING_DESC, isAdult: false", variables: "" },
            "anime": search && { arguments: "type: ANIME, search: $search, sort: SEARCH_MATCH, isAdult: false", variables: ", $search: String" },
        }

        const filters = listFilters[resource]

        if (filters) {
            const data = await anilistRequest(anilistPageQuery(filters), { page, perPage, search })
            const media = data?.Page?.media ?? []
            const list = media.map((item, index) => mapAniListMedia(item, (page - 1) * perPage + index + 1))

            return {
                // Jikan membungkus rekomendasi dalam properti "entry"
                data: resource === "recommendations/anime" ? list.map((item) => ({ entry: [item] })) : list,
                pagination: mapPagination(data?.Page?.pageInfo),
            }
        }

        // Detail anime berdasarkan ID MyAnimeList
        const detail = resource.match(/^anime\/(\d+)$/)

        if (detail) {
            const id = Number(detail[1])
            const detailQuery = `query ($id: Int) { Media(idMal: $id, type: ANIME) { ${mediaFields} } }`
            let data = await anilistRequest(detailQuery, { id })
            let media = data?.Media

            // Sebagian data AniList tidak punya idMal, coba pakai ID AniList
            if (!media) {
                data = await anilistRequest(`query ($id: Int) { Media(id: $id, type: ANIME) { ${mediaFields} } }`, { id })
                media = data?.Media
            }

            return media ? { data: mapAniListMedia(media) } : null
        }
    } catch (error) {
        console.error(`Gagal mengambil data dari AniList untuk ${resource}:`, error.message)
    }

    return null
}

export const getAnimeResponse = async (resource, query = "") => {
    const jikan = await fetchFromJikan(resource, query)

    if (jikan) return jikan

    // Jikan sedang tidak bisa dihubungi, pakai AniList
    const anilist = await fetchFromAniList(resource, query)

    if (anilist) {
        console.warn(`Memakai data cadangan dari AniList untuk ${resource}`)
        return anilist
    }

    return emptyResponse()
}

export const getNestedAnimeResponse = async(resource, objectProperty, query = "") => {
    const response = await getAnimeResponse(resource, query)

    // Tambahkan error handling untuk memastikan response.data ada
    if (!Array.isArray(response?.data)) {
        console.error("Response atau response.data tidak ditemukan:", response)
        return []
    }

    return response.data.flatMap(item => item?.[objectProperty] ?? [])
}

export const reproduce = (data, gap) => {
    if (!Array.isArray(data) || data.length === 0) {
        return { data: [] }
    }

    const safeGap = Math.min(gap, data.length)
    const first = Math.floor(Math.random() * (data.length - safeGap + 1))
    const last = first + safeGap

    const response = {
        data: data.slice(first, last),
    }

    return response
}
