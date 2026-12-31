
import os
import psycopg2

def get_connection():
    try:
        connection = psycopg2.connect(
            host=os.getenv("DB_HOST"),
            port=int(os.getenv("DB_PORT", "28841")),
            user=os.getenv("DB_USER"),
            password=os.getenv("DB_PASSWORD"),
            dbname=os.getenv("DB_NAME", "defaultdb"),
            sslmode="require"
        )

        print("Aiven PostgreSQL Connected Successfully!")
        return connection

    except psycopg2.Error as error:
        print("Database Connection Failed:", error)
        return None
