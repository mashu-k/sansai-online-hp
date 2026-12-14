"use client";
import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import { Card, CardContent } from "../ui/card";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Calendar, Clock, MapPin, User, ArrowLeft, Tag } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { db } from "@/lib/firebase";
import BlogSidebar from "../BlogSidebar";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getAuthor } from "@/lib/authors";
import LikeButton from "../blog/LikeButton";
import CommentSection from "../blog/CommentSection";
import LoginModal from "../auth/LoginModal";
import { useAuth } from "@/contexts/AuthContext";
import {
  doc,
  getDoc,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from "firebase/firestore";

// initialPost: サーバーコンポーネント（blog/[id]/page.jsx）が取得済みの記事。
// 渡された場合は初回描画から本文を出し、クライアント側の再取得は行わない。
const BlogPost = ({ initialPost = null }) => {
  const params = useParams();
  const id = params?.id || initialPost?.id;
  const [post, setPost] = useState(initialPost);
  const [loading, setLoading] = useState(!initialPost);
  const [relatedPosts, setRelatedPosts] = useState([]);
  const [loginOpen, setLoginOpen] = useState(false);
  const { user, isProfileComplete } = useAuth();

  const handleLoginRequired = () => {
    setLoginOpen(true);
  };

  useEffect(() => {
    if (!id) return;
    if (initialPost && initialPost.id === id) {
      // 本文はサーバー描画済み。関連記事だけクライアントで取得する。
      fetchRelatedPosts(initialPost.category, initialPost.id, initialPost.tags);
      return;
    }
    fetchPost();
  }, [id]);

  const fetchPost = async () => {
    try {
      setLoading(true);
      const docRef = doc(db, "posts", id);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        setPost({
          id: docSnap.id,
          ...data,
          date:
            data.createdAt?.toDate().toLocaleDateString("ja-JP") || data.date,
        });
        console.log("記事を取得しました:", docSnap.id);

        // 関連記事を取得（タグまたはカテゴリ）
        fetchRelatedPosts(data.category, docSnap.id, data.tags);
      } else {
        console.log("記事が見つかりません。ID:", id);
      }
    } catch (error) {
      console.error("記事の取得に失敗しました:", error);
      console.error("エラーの詳細:", error.message);
      console.error("エラーコード:", error.code);
    } finally {
      setLoading(false);
    }
  };

  const fetchRelatedPosts = async (category, currentPostId, tags = []) => {
    const maxPosts = 3;
    try {
      const postsRef = collection(db, "posts");
      let posts = [];
      const usedIds = new Set([currentPostId]);

      // 1. タグ一致で検索
      if (tags && tags.length > 0) {
        const tagQ = query(
          postsRef,
          where("status", "==", "published"),
          where("tags", "array-contains-any", tags),
          orderBy("createdAt", "desc")
        );
        const tagSnapshot = await getDocs(tagQ);
        tagSnapshot.docs.forEach((doc) => {
          if (!usedIds.has(doc.id)) {
            usedIds.add(doc.id);
            posts.push({
              id: doc.id,
              ...doc.data(),
              date:
                doc.data().createdAt?.toDate().toLocaleDateString("ja-JP") ||
                doc.data().date,
            });
          }
        });
      }

      // 2. 足りなければカテゴリー一致で補完
      if (posts.length < maxPosts && category) {
        const catQ = query(
          postsRef,
          where("status", "==", "published"),
          where("category", "==", category),
          orderBy("createdAt", "desc")
        );
        const catSnapshot = await getDocs(catQ);
        catSnapshot.docs.forEach((doc) => {
          if (!usedIds.has(doc.id) && posts.length < maxPosts) {
            usedIds.add(doc.id);
            posts.push({
              id: doc.id,
              ...doc.data(),
              date:
                doc.data().createdAt?.toDate().toLocaleDateString("ja-JP") ||
                doc.data().date,
            });
          }
        });
      }

      // 3. それでも足りなければ最新記事で補完
      if (posts.length < maxPosts) {
        const recentQ = query(
          postsRef,
          where("status", "==", "published"),
          orderBy("createdAt", "desc"),
          limit(maxPosts + 1)
        );
        const recentSnapshot = await getDocs(recentQ);
        recentSnapshot.docs.forEach((doc) => {
          if (!usedIds.has(doc.id) && posts.length < maxPosts) {
            usedIds.add(doc.id);
            posts.push({
              id: doc.id,
              ...doc.data(),
              date:
                doc.data().createdAt?.toDate().toLocaleDateString("ja-JP") ||
                doc.data().date,
            });
          }
        });
      }

      setRelatedPosts(posts.slice(0, maxPosts));
    } catch (error) {
      console.error("関連記事の取得に失敗しました:", error);
      // エラー時も最新記事を試みる
      try {
        const postsRef = collection(db, "posts");
        const fallbackQ = query(
          postsRef,
          where("status", "==", "published"),
          orderBy("createdAt", "desc"),
          limit(maxPosts + 1)
        );
        const fallbackSnapshot = await getDocs(fallbackQ);
        const fallbackPosts = fallbackSnapshot.docs
          .map((doc) => ({
            id: doc.id,
            ...doc.data(),
            date:
              doc.data().createdAt?.toDate().toLocaleDateString("ja-JP") ||
              doc.data().date,
          }))
          .filter((p) => p.id !== currentPostId);
        setRelatedPosts(fallbackPosts.slice(0, maxPosts));
      } catch {
        setRelatedPosts([]);
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background text-foreground pt-20 flex items-center justify-center">
        <p className="text-muted-foreground">読み込み中...</p>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="min-h-screen bg-background text-foreground pt-20 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">記事が見つかりません</h1>
          <Link href="/blog">
            <Button variant="outline">ブログ一覧に戻る</Button>
          </Link>
        </div>
      </div>
    );
  }

  // 著者（authorId 未選択・不明なら null → 表示しない）
  const author = getAuthor(post.authorId);

  return (
    <div className="min-h-screen bg-background text-foreground pt-20">
      {/* ヒーロー画像 */}
      <section className="relative h-96 overflow-hidden">
        <Image
          src={post.thumbnail}
          alt={post.title}
          fill
          priority
          className="object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />

        <div className="relative z-10 h-full flex items-end">
          <div className="max-w-7xl mx-auto px-4 pb-12 w-full">
            <Link href="/blog" className="block mb-6">
              <Button
                variant="outline"
                size="sm"
                className="bg-transparent text-white border-white hover:bg-white hover:text-black"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                ブログ一覧に戻る
              </Button>
            </Link>

            <Badge variant="secondary" className="mb-4">
              {post.category}
            </Badge>

            <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
              {post.title}
            </h1>

            <div className="flex items-center space-x-6 text-white/80">
              {author && (
                <Link
                  href={author.link}
                  className="flex items-center hover:text-white transition-colors"
                >
                  <User className="h-4 w-4 mr-2" />
                  {author.name}
                </Link>
              )}
              <div className="flex items-center">
                <Calendar className="h-4 w-4 mr-2" />
                {post.date}
              </div>

              <div className="flex items-center">
                <MapPin className="h-4 w-4 mr-2" />
                {post.location}
              </div>
            </div>

            {/* タグ */}
            <div className="flex flex-wrap gap-2 mt-4">
              {(post.tags || []).map((tag) => (
                <Link key={tag} href={`/blog?tag=${encodeURIComponent(tag)}`}>
                  <Badge
                    variant="outline"
                    className="text-white border-white/50 hover:bg-white/20 transition-colors cursor-pointer"
                  >
                    <Tag className="w-3 h-3 mr-1" />
                    {tag}
                  </Badge>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* メインコンテンツ */}
      <section className="py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* 記事本文 */}
            <div className="lg:col-span-2">
              <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8 }}
              >
                <div className="text-xl text-muted-foreground mb-8 leading-relaxed">
                  {post.excerpt}
                </div>
                <div className="prose prose-lg max-w-none">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h2: ({ children }) => (
                        <h2 className="text-3xl font-bold mt-12 mb-6 border-b-2 border-accent/20 pb-2">
                          {children}
                        </h2>
                      ),
                      h3: ({ children }) => (
                        <h3 className="text-2xl font-semibold mt-10 mb-4 border-l-4 border-accent pl-4">
                          {children}
                        </h3>
                      ),
                      h4: ({ children }) => (
                        <h4 className="text-xl font-medium mt-8 mb-3 text-accent/80 bg-accent/5 px-3 py-2 rounded-lg">
                          {children}
                        </h4>
                      ),
                      p: ({ node, children, ...props }) => {
                        // 画像が含まれている場合は、pタグをdivに変更
                        // （img はカスタム描画で <div> を返すため、<p> のままだと hydration エラーになる）
                        if (
                          node?.children?.some(
                            (child) => child.tagName === "img"
                          ) ||
                          React.Children.toArray(children).some(
                            (child) =>
                              React.isValidElement(child) &&
                              child.type === "img"
                          )
                        ) {
                          return (
                            <div
                              className="mb-6 leading-relaxed text-foreground/90 text-base"
                              {...props}
                            >
                              {children}
                            </div>
                          );
                        }
                        return (
                          <p
                            className="mb-6 leading-relaxed text-foreground/90 text-base"
                            {...props}
                          >
                            {children}
                          </p>
                        );
                      },
                      strong: ({ children }) => (
                        <strong className="text-accent font-semibold">
                          {children}
                        </strong>
                      ),
                      em: ({ children }) => (
                        <em className="italic text-foreground/80">
                          {children}
                        </em>
                      ),
                      code: ({ children }) => (
                        <code className="px-2 py-1 bg-muted rounded text-sm font-mono text-accent border border-border/30">
                          {children}
                        </code>
                      ),
                      li: ({ children }) => (
                        <li className="ml-6 mb-3 text-foreground/90 leading-relaxed">
                          {children}
                        </li>
                      ),
                      ul: ({ children }) => (
                        <ul className="mb-6 list-disc">{children}</ul>
                      ),
                      ol: ({ children }) => (
                        <ol className="mb-6 list-decimal list-inside">
                          {children}
                        </ol>
                      ),
                      blockquote: ({ children }) => (
                        <blockquote className="border-l-4 border-accent/40 pl-6 py-4 my-6 bg-accent/5 rounded-r-lg italic text-foreground/80">
                          {children}
                        </blockquote>
                      ),
                      a: ({ href, children }) => (
                        <a
                          href={href}
                          className="text-accent hover:text-accent/80 hover:underline transition-colors duration-200 underline-offset-2"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {children}
                        </a>
                      ),
                      img: ({ src, alt }) => (
                        <div className="my-8">
                          {/* 縦長写真が画面を占領しないよう高さを上限で抑え、横長はそのまま幅いっぱい */}
                          <img
                            src={src}
                            alt={alt}
                            loading="lazy"
                            decoding="async"
                            className="block mx-auto w-auto max-w-full max-h-[60vh] md:max-h-[70vh] object-contain shadow-lg border border-border/30"
                          />
                          {alt && (
                            <div className="text-center text-sm text-muted-foreground mt-3 italic">
                              {alt}
                            </div>
                          )}
                        </div>
                      ),
                    }}
                  >
                    {post.content}
                  </ReactMarkdown>
                </div>

                {/* 著者（未選択なら非表示） */}
                {author && (
                  <Link href={author.link} className="block mt-12">
                    <Card className="hover:shadow-lg transition-shadow">
                      <CardContent className="flex items-center gap-4 p-6">
                        <Image
                          src={author.image}
                          alt={author.name}
                          width={64}
                          height={64}
                          className="rounded-full object-cover w-16 h-16"
                        />
                        <div>
                          <div className="text-xs text-muted-foreground mb-1">
                            この記事を書いた人
                          </div>
                          <div className="text-lg font-bold">{author.name}</div>
                          <div className="text-sm text-accent">
                            {author.nameEng}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                )}

                {/* いいねボタン */}
                <div className="mt-12 flex justify-center">
                  <LikeButton
                    postId={id}
                    onLoginRequired={handleLoginRequired}
                  />
                </div>

                {/* コメントセクション */}
                <div className="mt-12 border-t border-border/50 pt-8">
                  <CommentSection
                    postId={id}
                    onLoginRequired={handleLoginRequired}
                  />
                </div>

                {/* ログイン・プロフィール設定モーダル */}
                <LoginModal open={loginOpen} onOpenChange={setLoginOpen} />

                {/* 記事下の関連記事 */}
                <div className="mt-12">
                  <h2 className="text-2xl font-bold mb-6">関連記事</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {relatedPosts.map((relatedPost) => (
                      <Link
                        key={relatedPost.id}
                        href={`/blog/${relatedPost.id}`}
                      >
                        <Card className="card-hover bg-card/50 backdrop-blur-sm border-border/50 overflow-hidden h-full">
                          <div className="aspect-video overflow-hidden relative">
                            <Image
                              src={relatedPost.thumbnail}
                              alt={relatedPost.title}
                              fill
                              sizes="(min-width: 768px) 50vw, 100vw"
                              className="object-cover transition-transform duration-300 hover:scale-110"
                            />
                          </div>
                          <CardContent className="p-4">
                            <p className="text-sm text-accent mb-2">
                              {relatedPost.date}
                            </p>
                            <h3 className="text-lg font-medium mb-2 text-card-foreground line-clamp-2">
                              {relatedPost.title}
                            </h3>
                            <Badge variant="secondary" className="text-xs">
                              {relatedPost.category}
                            </Badge>
                          </CardContent>
                        </Card>
                      </Link>
                    ))}
                  </div>
                </div>
              </motion.div>
            </div>

            {/* サイドバー */}
            <div className="lg:col-span-1">
              <div className="sticky top-8">
                <BlogSidebar currentPostId={parseInt(id)} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default BlogPost;
