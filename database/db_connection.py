
import mysql.connector
import getpass

def get_connection():
    try:
        password = getpass.getpass("Enter MySQL root password: ")

        connection = mysql.connector.connect(
            host="localhost",
            user="root",
            password=password,
            database="settlementguard"
        )

        print("MySQL Database Connected Successfully!")
        return connection

    except mysql.connector.Error as error:
        print("Database Connection Failed:", error)
        return None
