"use client";
import { useState } from "react";
import Image from "next/image";
import Icon from "@/components/ui/Icon";
import styles from "./perfil.module.css";
export default function ProfileAvatar({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return <div className={styles.avatar}>{src && !failed
    ? <Image src={src} alt={`Fotografía de ${name || "perfil"}`} width={112} height={112} unoptimized referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    : <span role="img" aria-label="Sin fotografía de perfil"><Icon name="user" size={44} /></span>}</div>;
}
