export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      chequeo_items: {
        Row: {
          chequeo_id: string
          id: string
          nota_pertenencias: string | null
          punto_checklist_id: string
          resultado: Database["public"]["Enums"]["resultado_checklist"]
        }
        Insert: {
          chequeo_id: string
          id?: string
          nota_pertenencias?: string | null
          punto_checklist_id: string
          resultado: Database["public"]["Enums"]["resultado_checklist"]
        }
        Update: {
          chequeo_id?: string
          id?: string
          nota_pertenencias?: string | null
          punto_checklist_id?: string
          resultado?: Database["public"]["Enums"]["resultado_checklist"]
        }
        Relationships: [
          {
            foreignKeyName: "chequeo_items_chequeo_id_fkey"
            columns: ["chequeo_id"]
            isOneToOne: false
            referencedRelation: "chequeos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chequeo_items_punto_checklist_id_fkey"
            columns: ["punto_checklist_id"]
            isOneToOne: false
            referencedRelation: "puntos_checklist"
            referencedColumns: ["id"]
          },
        ]
      }
      chequeo_lavadores: {
        Row: {
          chequeo_id: string
          usuario_id: string
        }
        Insert: {
          chequeo_id: string
          usuario_id: string
        }
        Update: {
          chequeo_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chequeo_lavadores_chequeo_id_fkey"
            columns: ["chequeo_id"]
            isOneToOne: false
            referencedRelation: "chequeos"
            referencedColumns: ["id"]
          },
        ]
      }
      chequeos: {
        Row: {
          created_at: string
          fecha_hora: string
          id: string
          registrado_por: string
          tipo_servicio: string
          vehiculo_id: string
        }
        Insert: {
          created_at?: string
          fecha_hora?: string
          id?: string
          registrado_por: string
          tipo_servicio: string
          vehiculo_id: string
        }
        Update: {
          created_at?: string
          fecha_hora?: string
          id?: string
          registrado_por?: string
          tipo_servicio?: string
          vehiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chequeos_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      equipos: {
        Row: {
          activo: boolean
          created_at: string
          descripcion: string | null
          id: string
          nombre: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          descripcion?: string | null
          id?: string
          nombre: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          descripcion?: string | null
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      falla_fotos: {
        Row: {
          created_at: string
          falla_id: string
          id: string
          url: string
        }
        Insert: {
          created_at?: string
          falla_id: string
          id?: string
          url: string
        }
        Update: {
          created_at?: string
          falla_id?: string
          id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "falla_fotos_falla_id_fkey"
            columns: ["falla_id"]
            isOneToOne: false
            referencedRelation: "fallas"
            referencedColumns: ["id"]
          },
        ]
      }
      fallas: {
        Row: {
          chequeo_item_id: string | null
          created_at: string
          descripcion: string
          equipo_id: string | null
          estado: Database["public"]["Enums"]["estado_falla"]
          fecha: string
          id: string
          producto_id: string | null
          reportado_por: string
          vehiculo_id: string | null
        }
        Insert: {
          chequeo_item_id?: string | null
          created_at?: string
          descripcion: string
          equipo_id?: string | null
          estado?: Database["public"]["Enums"]["estado_falla"]
          fecha?: string
          id?: string
          producto_id?: string | null
          reportado_por: string
          vehiculo_id?: string | null
        }
        Update: {
          chequeo_item_id?: string | null
          created_at?: string
          descripcion?: string
          equipo_id?: string | null
          estado?: Database["public"]["Enums"]["estado_falla"]
          fecha?: string
          id?: string
          producto_id?: string | null
          reportado_por?: string
          vehiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fallas_chequeo_item_id_fkey"
            columns: ["chequeo_item_id"]
            isOneToOne: false
            referencedRelation: "chequeo_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fallas_equipo_id_fkey"
            columns: ["equipo_id"]
            isOneToOne: false
            referencedRelation: "equipos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fallas_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fallas_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      mantenimientos_equipo: {
        Row: {
          created_at: string
          descripcion: string
          equipo_id: string
          falla_id: string | null
          fecha: string
          id: string
          realizado_por: string
        }
        Insert: {
          created_at?: string
          descripcion: string
          equipo_id: string
          falla_id?: string | null
          fecha?: string
          id?: string
          realizado_por: string
        }
        Update: {
          created_at?: string
          descripcion?: string
          equipo_id?: string
          falla_id?: string | null
          fecha?: string
          id?: string
          realizado_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "mantenimientos_equipo_equipo_id_fkey"
            columns: ["equipo_id"]
            isOneToOne: false
            referencedRelation: "equipos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mantenimientos_equipo_falla_id_fkey"
            columns: ["falla_id"]
            isOneToOne: false
            referencedRelation: "fallas"
            referencedColumns: ["id"]
          },
        ]
      }
      productos: {
        Row: {
          activo: boolean
          created_at: string
          id: string
          nombre: string
          stock_actual: number
          stock_minimo: number
          unidad_medida: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          id?: string
          nombre: string
          stock_actual?: number
          stock_minimo?: number
          unidad_medida: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          id?: string
          nombre?: string
          stock_actual?: number
          stock_minimo?: number
          unidad_medida?: string
        }
        Relationships: []
      }
      puntos_checklist: {
        Row: {
          activo: boolean
          created_at: string
          id: string
          nombre: string
          orden: number
        }
        Insert: {
          activo?: boolean
          created_at?: string
          id?: string
          nombre: string
          orden: number
        }
        Update: {
          activo?: boolean
          created_at?: string
          id?: string
          nombre?: string
          orden?: number
        }
        Relationships: []
      }
      uso_productos: {
        Row: {
          cantidad: number
          chequeo_id: string
          created_at: string
          id: string
          producto_id: string
        }
        Insert: {
          cantidad: number
          chequeo_id: string
          created_at?: string
          id?: string
          producto_id: string
        }
        Update: {
          cantidad?: number
          chequeo_id?: string
          created_at?: string
          id?: string
          producto_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "uso_productos_chequeo_id_fkey"
            columns: ["chequeo_id"]
            isOneToOne: false
            referencedRelation: "chequeos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "uso_productos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
        ]
      }
      vehiculos: {
        Row: {
          activo: boolean
          created_at: string
          id: string
          marca_modelo: string
          placa: string
          tipo: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          id?: string
          marca_modelo: string
          placa: string
          tipo: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          id?: string
          marca_modelo?: string
          placa?: string
          tipo?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      crear_chequeo: {
        Args: {
          p_items: Json
          p_lavadores: string[]
          p_registrado_por: string
          p_tipo_servicio: string
          p_vehiculo_id: string
        }
        Returns: string
      }
      registrar_uso_producto: {
        Args: {
          p_cantidad: number
          p_chequeo_id: string
          p_producto_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      estado_falla: "abierta" | "resuelta"
      resultado_checklist: "excelente" | "corregir"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      estado_falla: ["abierta", "resuelta"],
      resultado_checklist: ["excelente", "corregir"],
    },
  },
} as const

