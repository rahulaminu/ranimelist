import prisma from '@/libs/prisma'
import { log } from 'console';
import React from 'react'

const CommentBox = async ({ anime_mal_id }) => {
    let comments = []

    try {
        comments = await prisma.comment.findMany({ where: { anime_mal_id } });
    } catch (error) {
        console.error("Gagal mengambil komentar:", error.message)
    }
    
    return (
        <div className='grid grid-cols-4 gap-4 mb-4'>
            {comments.map(comment => {
                return (
                    <div key={comment.id} className='text-color-dark bg-color-primary p-4'>
                        <p>{comment.username}</p>
                        <p>{comment.comment}</p>
                    </div>
                )
            })}
        </div>
    )
}

export default CommentBox