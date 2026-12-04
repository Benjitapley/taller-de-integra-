import {Redirect,useLocalSearchParams} from "expo-router";
export default function Compatibilidad(){const {id}=useLocalSearchParams<{id:string}>();return <Redirect href={{pathname:"/publicaciones/[id]/postulantes",params:{id}}}/>;}
