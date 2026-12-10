export const IGV = 0.18;

export const WHATSAPP_TELEFONO = "51966934715";

export const categorias = [
  "Todos",
  "Maquinaria",
  "Demolición",
  "Concreto",
  "Construcción",
];

export const servicios = [
  {
    id: "retroexcavadora",
    nombre: "Alquiler de retroexcavadora",
    categoria: "Maquinaria",
    unidad: "hora",
    precioUnitario: 120,
    minimo: 4,
    maximo: 500,
    descripcion: "Excavación, nivelación y zanjeo.",
    imagen: "../img/alq.jpg",
  },
  {
    id: "demolicion",
    nombre: "Demolición y eliminación",
    categoria: "Demolición",
    unidad: "m2",
    precioUnitario: 35,
    minimo: 10,
    maximo: 10000,
    descripcion: "Demolición de estructuras y retiro de escombros.",
    imagen: "../img/dem1.png",
  },
  {
    id: "concreto",
    nombre: "Concreto premezclado f'c=210",
    categoria: "Concreto",
    unidad: "m3",
    precioUnitario: 380,
    minimo: 8,
    maximo: 2000,
    descripcion: "Dosificación exacta, con aditivo plastificante y retardante.",
    imagen: "../img/premes2.jpg",
  },
  {
    id: "construccion",
    nombre: "Construcción en general (mano de obra)",
    categoria: "Construcción",
    unidad: "m2",
    precioUnitario: 450,
    minimo: 20,
    maximo: 5000,
    descripcion: "Obra gruesa, albañilería y acabados.",
    imagen: "../img/construccion1.jpg",
  },
];
