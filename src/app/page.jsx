import AnimeList from "@/components/AnimeList"
import Header from "@/components/AnimeList/Header"
import { getAnimeResponse, getNestedAnimeResponse, reproduce } from "@/libs/api-libs"

const Page = async () => {

  const [topAnime, recommendations] = await Promise.all([
    getAnimeResponse("top/anime", "limit=10"),
    getNestedAnimeResponse("recommendations/anime", "entry", "limit=20"),
  ])
  const recommendedAnime = reproduce(recommendations, 10)
  return (
    <>
      <section>
        <Header title={"Paling Populer"} linkTitle={"Lihat Semua"} linkHref={"/populer"} />
        <AnimeList api={topAnime} />
      </section>
      
      <section>
        <Header title={"Rekomendasi"} />
        <AnimeList api={recommendedAnime} />
      </section>
    </>
  );
}

export default Page;