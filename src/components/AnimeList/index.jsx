import Image from "next/image";
import Link from "next/link";

const AnimeList = ({ api }) => {
    const animeList = api?.data ?? []

    if (animeList.length === 0) {
        return (
            <p className="px-4 py-8 text-color-primary">
                Anime tidak ditemukan atau gagal dimuat. Silakan coba lagi nanti.
            </p>
        )
    }

    return (
        <div className="grid md:grid-cols-5 sm:grid-cols-3 grid-cols-2 gap-4 px-4">
            {animeList.map((anime, index) => {
                return (
                    <Link href={`/anime/${anime.mal_id}`} className="cursor-pointer text-color-primary hover:text-color-accent transition-all"
                    key={index}>
                        <Image src={anime.images.webp.image_url} alt="..." width={350} height={350} className="w-full object-cover"></Image>
                        <h3 className="font-bold md:text-xl text-md p-4">{anime.title} </h3>
                    </Link>)
            })}
        </div>
    );
}

export default AnimeList;